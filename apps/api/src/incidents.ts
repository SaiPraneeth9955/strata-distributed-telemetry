import { BadRequestException, ConflictException, Controller, ForbiddenException, Get, NotFoundException, Param, Patch, Body, Req, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { z } from 'zod';
import { identity, operator, parse } from './auth';
import { history, rows, transaction } from './db';
import topics from '../../../packages/contracts/topics.json';

const outgoing: Record<string, Record<string, string>> = {
  OPEN: { acknowledge: 'ACKNOWLEDGED', escalate: 'IN_PROGRESS', resolve: 'RESOLVED' },
  ACKNOWLEDGED: { start: 'IN_PROGRESS', escalate: 'IN_PROGRESS', resolve: 'RESOLVED' },
  IN_PROGRESS: { resolve: 'RESOLVED', escalate: 'IN_PROGRESS' },
  RESOLVED: { reopen: 'REOPENED' },
  REOPENED: { acknowledge: 'ACKNOWLEDGED', start: 'IN_PROGRESS', escalate: 'IN_PROGRESS', resolve: 'RESOLVED' }
};
const change = z.object({
  version: z.number().int().positive(),
  action: z.enum(['acknowledge','start','escalate','resolve','reopen','assign','note']),
  note: z.string().trim().min(1).max(1000).optional(),
  owner: z.string().max(36).optional()
}).strict();

@ApiBearerAuth() @ApiTags('Incidents')
@Controller('incidents')
export class IncidentController {
  @Get()
  async list(@Req() req: Request, @Query('status') status?: string, @Query('severity') severity?: string,
    @Query('vehicle') vehicle?: string, @Query('offset') offset?: string) {
    const page = parse(z.coerce.number().int().min(0).max(10000), offset ?? 0);
    return rows(`SELECT i.*,u.name AS owner_name FROM incidents i LEFT JOIN users u ON u.org=i.org AND u.id=i.owner
      WHERE i.org=? AND (? IS NULL OR i.status=?) AND (? IS NULL OR i.severity=?) AND (? IS NULL OR i.vehicle=?)
      ORDER BY FIELD(i.status,'RESOLVED'),FIELD(i.severity,'critical','warning'),i.updated DESC,i.id LIMIT 100 OFFSET ` + page,
      [(await identity(req)).org,status??null,status??null,severity??null,severity??null,vehicle??null,vehicle??null]);
  }
  @Get(':id')
  async detail(@Req() req: Request, @Param('id') id: string) {
    const org = (await identity(req)).org;
    const [incident] = await rows('SELECT * FROM incidents WHERE org=? AND id=?', [org,id]);
    if (!incident) throw new NotFoundException('Incident not found');
    const [timeline, notifications] = await Promise.all([
      rows(`SELECT a.*,u.name AS actor_name FROM incident_audit a LEFT JOIN users u ON u.org=a.org AND u.id=a.actor
        WHERE a.org=? AND a.incident=? ORDER BY a.id LIMIT 500`,[org,id]),
      rows(`SELECT n.channel,n.delivered,n.delivery_key,o.created AS queuedAt,
        GREATEST(n.delivered,COALESCE(o.created,i.created),i.created) AS timelineAt,
        n.delivered<GREATEST(COALESCE(o.created,i.created),i.created) AS clockDiscontinuity
        FROM notifications n JOIN incidents i ON i.org=n.org AND i.id=n.incident
        LEFT JOIN outbox o ON o.org=n.org AND o.id=CAST(SUBSTRING(n.delivery_key,8) AS UNSIGNED)
        WHERE n.org=? AND n.incident=? ORDER BY timelineAt,o.id,n.delivery_key LIMIT 100`, [org,id])
    ]);
    return { incident, timeline, notifications };
  }

  @Get(':id/replay')
  async replay(@Req() req: Request, @Param('id') id: string) {
    const detail = await this.detail(req,id);
    const { incident, timeline } = detail;
    const source = await history.findOne({ org: incident.org, vehicle: incident.vehicle, eventId: incident.source_id });
    const anchor = Date.parse(source?.observedAt ?? incident.created.toISOString());
    const start = new Date(anchor - 15 * 60_000).toISOString();
    const recordedEnd = Date.parse(timeline.at(-1)?.occurred ?? incident.created);
    const end = new Date(Math.max(anchor,recordedEnd) + 5 * 60_000).toISOString();
    const filter = { org: incident.org, vehicle: incident.vehicle, observedAt: { $gte: start, $lte: end },
      ingestedAt: { $lte: new Date(Math.max(anchor,recordedEnd) + 5 * 60_000).toISOString() } };
    const samples = await history.find(filter).sort({ observedAt: 1, sequence: 1, eventId: 1 }).limit(2001).toArray();
    return { ...detail, source, start, end, afterWindowOpen: Date.now() < Date.parse(end),
      truncated: samples.length > 2000, samples: samples.slice(0,2000) };
  }

  @Patch(':id')
  async update(@Req() req: Request, @Param('id') id: string, @Body() body: unknown) {
    const actor = await operator(req);
    const input = parse(change,body);
    if (input.action === 'reopen' && actor.role !== 'admin') throw new ForbiddenException('Only administrators can reopen incidents');
    if (['resolve','reopen','note'].includes(input.action) && !input.note) throw new BadRequestException('A reason is required');
    return transaction(async db => {
      const [current] = await rows('SELECT * FROM incidents WHERE org=? AND id=? FOR UPDATE', [actor.org,id],db);
      if (!current) throw new NotFoundException('Incident not found');
      if (current.version !== input.version) throw new ConflictException('This incident changed. Reload and review the latest state.');
      const metadataOnly = input.action === 'assign' || input.action === 'note';
      const status = metadataOnly ? current.status : outgoing[current.status]?.[input.action];
      if (!status) throw new ConflictException('Action is unavailable in the current state');
      let owner = current.owner;
      if (input.action === 'assign') {
        if (!input.owner) throw new BadRequestException('Choose an owner');
        const [match] = await rows('SELECT id FROM users WHERE org=? AND id=? AND role<>?', [actor.org,input.owner,'viewer'],db);
        if (!match) throw new BadRequestException('Choose an operations user in this organization');
        owner = match.id;
      }
      const version = input.version + 1;
      const severity = input.action === 'escalate' ? 'critical' : current.severity;
      await db.execute(`UPDATE incidents SET status=?,owner=?,severity=?,version=?,updated=UTC_TIMESTAMP(3)
        WHERE org=? AND id=? AND version=?`,[status,owner,severity,version,actor.org,id,input.version]);
      const details = { before: current.status, status, owner, severity, version, note: input.note ?? null };
      await db.execute('INSERT INTO incident_audit(org,incident,actor,action,details) VALUES (?,?,?,?,?)',
        [actor.org,id,actor.sub,input.action,JSON.stringify(details)]);
      await db.execute('INSERT INTO outbox(org,vehicle,topic,payload) VALUES (?,?,?,?)',
        [actor.org,current.vehicle,topics.incidentUpdated,JSON.stringify({
          ...details, org: actor.org,id, vehicle: current.vehicle, title: current.title, action: input.action,
          correlationId: current.correlation_id
        })]);
      return { id, ...details };
    });
  }
}
