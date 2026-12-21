import json
import os
from contextlib import asynccontextmanager
from threading import Event, Thread
from time import monotonic

from confluent_kafka import Consumer, KafkaException, Producer, TopicPartition
from fastapi import FastAPI, Response
from opentelemetry import propagate, trace
from opentelemetry.exporter.otlp.proto.http.trace_exporter import OTLPSpanExporter
from opentelemetry.sdk.resources import Resource
from opentelemetry.sdk.trace import TracerProvider
from opentelemetry.sdk.trace.export import BatchSpanProcessor
from opentelemetry.sdk.trace.sampling import ParentBased, TraceIdRatioBased
from pydantic import ValidationError

from detector import Reading, RollingDetector, normalize

with open("topics.json", encoding="utf-8") as topic_file:
    TOPICS = json.load(topic_file)

stop = Event()
metrics = {"processed": 0, "dead_lettered": 0, "restarts": 0, "last_processing_ms": None}
state = {"last_poll": 0.0, "assigned": False}
tracer = trace.get_tracer("strata.telemetry")


def consume() -> None:
    broker = os.environ.get("KAFKA_BROKERS", "kafka:9092")
    while not stop.is_set():
        consumer = Consumer({
            "bootstrap.servers": broker, "group.id": "strata-processor-v1", "auto.offset.reset": "earliest",
            "enable.auto.commit": False, "enable.auto.offset.store": False, "queued.max.messages.kbytes": 8192,
            "socket.timeout.ms": 8000, "partition.assignment.strategy": "range",
        })
        producer = Producer({"bootstrap.servers": broker, "enable.idempotence": True,
                             "delivery.timeout.ms": 9000, "queue.buffering.max.messages": 128, "linger.ms": 1})
        detector = RollingDetector()
        try:
            consumer.subscribe([TOPICS["raw"]])
            while not stop.is_set():
                batch = consumer.consume(num_messages=64, timeout=0.25)
                state.update(last_poll=monotonic(), assigned=bool(consumer.assignment()))
                if not batch:
                    continue
                start = monotonic()
                offsets = {}
                deliveries = []
                dead = 0
                for message in batch:
                    if message.error():
                        raise KafkaException(message.error())
                    topic, partition, offset = message.topic(), message.partition(), message.offset()
                    parent = {name: value.decode("ascii", errors="ignore") for name, value in (message.headers() or [])
                              if name in {"traceparent", "tracestate"} and value}
                    with tracer.start_as_current_span("telemetry.normalize", context=propagate.extract(parent)):
                        try:
                            reading = Reading.model_validate_json(message.value() or b"")
                            value = normalize(reading)
                            value["anomalies"].extend(detector.evaluate(reading))
                            target = TOPICS["processed"]
                        except ValidationError as error:
                            target = TOPICS["dlq"]
                            value = {"sourceTopic": topic, "partition": partition, "offset": offset,
                                     "issues": [{"path": e["loc"], "type": e["type"]} for e in error.errors()]}
                            dead += 1
                        output = {}
                        propagate.inject(output)
                        producer.produce(target, key=message.key(), value=json.dumps(value), headers=list(output.items()),
                                         on_delivery=lambda error, _: deliveries.append(error))
                    offsets[(topic, partition)] = offset + 1
                if producer.flush(10) or len(deliveries) != len(batch) or any(deliveries):
                    raise RuntimeError("Kafka did not acknowledge every output in the batch")
                committed = consumer.commit(offsets=[
                    TopicPartition(topic, partition, offset) for (topic, partition), offset in offsets.items()
                ], asynchronous=False)
                if any(partition.error for partition in committed):
                    raise RuntimeError("Kafka rejected offset commit")
                metrics["processed"] += len(batch) - dead
                metrics["dead_lettered"] += dead
                metrics["last_processing_ms"] = round((monotonic() - start) * 1000, 2)
        except (KafkaException, RuntimeError, BufferError) as error:
            state["assigned"] = False
            metrics["restarts"] += 1
            print(json.dumps({"event": "processor.retry", "error": str(error)}), flush=True)
            stop.wait(min(5, 0.6 + metrics["restarts"] * 0.2))
        finally:
            consumer.close()


@asynccontextmanager
async def lifespan(_):
    endpoint = os.environ.get("OTEL_EXPORTER_OTLP_TRACES_ENDPOINT")
    provider = None
    if endpoint:
        ratio = float(os.environ.get("OTEL_TRACES_SAMPLER_ARG", "0.02"))
        provider = TracerProvider(resource=Resource.create({"service.name": "strata-processor"}),
                                  sampler=ParentBased(TraceIdRatioBased(ratio)))
        provider.add_span_processor(BatchSpanProcessor(OTLPSpanExporter(endpoint=endpoint)))
        trace.set_tracer_provider(provider)
    stop.clear()
    worker = Thread(target=consume, name="kafka-telemetry", daemon=True)
    worker.start()
    yield
    stop.set()
    worker.join(15)
    if provider:
        provider.shutdown()


app = FastAPI(title="Strata Telemetry Processor", lifespan=lifespan)


@app.get("/health")
def health(response: Response):
    ready = state["assigned"] and monotonic() - state["last_poll"] < 20
    response.status_code = 200 if ready else 503
    return {"ready": ready, **metrics}
