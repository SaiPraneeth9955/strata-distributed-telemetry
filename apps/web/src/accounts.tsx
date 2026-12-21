import { useState, type FormEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { api, resource } from './api';
import { Failure, Heading } from './components';

type Account={id:string;name:string;email:string;role:string;enabled:number};
const roles=['admin','engineer','viewer'];

export function Accounts(){
  const accounts=resource<Account[]>('/admin/accounts');
  const client=useQueryClient();
  const [selected,select]=useState<Account|null>(null);
  const [error,setError]=useState<unknown>();
  const [pending,setPending]=useState(false);
  const [message,setMessage]=useState('');
  async function save(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    if(pending)return;
    const form=event.currentTarget;
    const fields=new FormData(form);
    const password=String(fields.get('password')??'');
    const body={name:fields.get('name'),role:fields.get('role'),...(password?{password}:{}),
      ...(selected?{enabled:fields.get('enabled')==='on'}:{email:fields.get('email')})};
    setPending(true);setError(undefined);setMessage('');
    try {
      await api('/admin/accounts'+(selected?'/'+selected.id:''),{method:selected?'PATCH':'POST',body:JSON.stringify(body)});
      select(null);form.reset();
      await client.invalidateQueries({queryKey:['/admin/accounts']});
      setMessage('Account saved.');
    } catch(err){setError(err);}
    finally{setPending(false);}
  }
  return <>
    <Heading title="User administration" description="Manage access for your organization."/>
    {accounts.isPending&&<p role="status">Loading accounts…</p>}
    {accounts.error&&<Failure error={accounts.error}/>}
    <section className="panel account-directory"><div className="table-wrap"><table>
      <thead><tr><th>Name</th><th className="account-email">Email</th><th>Role</th><th>Access</th><th>Actions</th></tr></thead>
      <tbody>{accounts.data?.map(account=><tr key={account.id}>
        <td>{account.name}<small className="account-email-inline">{account.email}</small></td>
        <td className="account-email">{account.email}</td><td>{account.role}</td><td>{account.enabled?'Active':'Disabled'}</td>
        <td><button aria-label={'Edit '+account.name} disabled={pending}
          onClick={()=>{select(account);setMessage('');setError(undefined);}}>Edit</button></td>
      </tr>)}</tbody>
    </table></div></section>
    <form key={selected?.id??'create'} className="panel content operation-form account-form" onSubmit={save}>
      <h2>{selected?'Edit '+selected.name:'Create account'}</h2>
      <label>Name<input name="name" required maxLength={100} defaultValue={selected?.name}/></label>
      {!selected&&<label>Email<input name="email" type="email" required maxLength={150}/></label>}
      <label>Role<select name="role" defaultValue={selected?.role??'viewer'}>{roles.map(role=><option key={role}>{role}</option>)}</select></label>
      <label>{selected?'New password (optional)':'Initial password'}<input name="password" type="password" autoComplete="new-password"
        required={!selected} minLength={12} maxLength={128}/></label>
      {selected&&<label><input name="enabled" type="checkbox" defaultChecked={!!selected.enabled}/> Account enabled</label>}
      {error!=null&&<Failure error={error}/>}
      <p role="status">{message}</p>
      <div className="controls"><button className="primary" disabled={pending}>{pending?'Saving…':'Save account'}</button>
        {selected&&<button type="button" disabled={pending} onClick={()=>{select(null);setError(undefined);}}>Cancel</button>}</div>
    </form>
  </>;
}
