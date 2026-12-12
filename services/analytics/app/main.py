import os, time, hmac, logging, json
from fastapi import FastAPI, Header, HTTPException, Request
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field
from . import calc

log = logging.getLogger("fincore-analytics")
app = FastAPI(title="FinCore Analytics (Python Decimal service)", version="1.0.0")


def _key() -> str:
    return os.environ.get("ANALYTICS_SERVICE_KEY", "")


def guard(x_service_key: str | None):
    """If ANALYTICS_SERVICE_KEY is set, callers must send it. Constant-time compare."""
    key = _key()
    if key and not (x_service_key and hmac.compare_digest(x_service_key, key)):
        raise HTTPException(status_code=401, detail="missing or wrong service key")


@app.exception_handler(ValueError)
async def value_error(_: Request, exc: ValueError):
    return JSONResponse(status_code=422, content={"error": {"code": "INVALID_INPUT", "message": str(exc)}})


@app.exception_handler(TypeError)
async def type_error(_: Request, exc: TypeError):
    return JSONResponse(status_code=422, content={"error": {"code": "INVALID_INPUT", "message": str(exc)}})


@app.get("/health")
def health():
    return {"status": "ok", "service": "fincore-analytics"}


class FeeIn(BaseModel):
    amount: str
    percent: str = "0.5"
    minimum: str = "1"
    maximum: str = "50"


class InterestIn(BaseModel):
    principal: str
    annualRatePercent: str
    days: int = Field(ge=0, le=36500)


class Entry(BaseModel):
    direction: str
    amount: str
    reference: str | None = None


class StatementIn(BaseModel):
    opening: str = "0"
    entries: list[Entry] = Field(max_length=10000)


class Row(BaseModel):
    reference: str
    amount: str


class ReconIn(BaseModel):
    ledger: list[Row] = Field(max_length=50000)
    provider: list[Row] = Field(max_length=50000)


class Tx(BaseModel):
    id: str
    accountId: str
    amount: str
    at: str


class RiskIn(BaseModel):
    transactions: list[Tx] = Field(max_length=50000)


@app.post("/v1/fee")
def fee(body: FeeIn, x_service_key: str | None = Header(default=None)):
    guard(x_service_key)
    return calc.transfer_fee(body.amount, body.percent, body.minimum, body.maximum)


@app.post("/v1/interest")
def interest(body: InterestIn, x_service_key: str | None = Header(default=None)):
    guard(x_service_key)
    return calc.interest(body.principal, body.annualRatePercent, body.days)


@app.post("/v1/statement")
def statement(body: StatementIn, x_service_key: str | None = Header(default=None)):
    guard(x_service_key)
    return calc.statement(body.opening, [e.model_dump() for e in body.entries])


@app.post("/v1/reconcile")
def reconcile(body: ReconIn, x_service_key: str | None = Header(default=None)):
    guard(x_service_key)
    return calc.reconcile([r.model_dump() for r in body.ledger], [r.model_dump() for r in body.provider])


@app.post("/v1/risk-flags")
def risk_flags(body: RiskIn, x_service_key: str | None = Header(default=None)):
    guard(x_service_key)
    return {"flags": calc.velocity_flags([t.model_dump() for t in body.transactions]),
            "note": "Rule based flags for human review. Not an automated decision."}
