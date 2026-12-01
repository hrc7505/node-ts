import { Request, Response } from "express";
import { log } from "node:console";

export type BankConnectionStatus =
    | "pending"
    | "connected"
    | "expiring"
    | "expired"
    | "disconnected"
    | "failed";

export interface BankConnectionRecord {
    id: string;
    bank_name: string;
    status: BankConnectionStatus;
    expires_on: string;
    status_reason: string;
}

const VALID_STATUSES = new Set<BankConnectionStatus>([
    "pending",
    "connected",
    "expiring",
    "expired",
    "disconnected",
    "failed",
]);

function defaultExpiryDate(daysFromNow = 365): string {
    const d = new Date(Date.now() + daysFromNow * 24 * 60 * 60 * 1000);
    return d.toISOString().slice(0, 10);
}

// In-memory store seeded with sample connections (secrets/API keys are never stored or returned)
const bankConnections = new Map<string, BankConnectionRecord>([
    [
        "conn-rbc-001",
        {
            id: "conn-rbc-001",
            bank_name: "RBC",
            status: "connected",
            expires_on: defaultExpiryDate(180),
            status_reason: "API key active",
        },
    ],
    [
        "conn-td-002",
        {
            id: "conn-td-002",
            bank_name: "TD Commercial",
            status: "expiring",
            expires_on: defaultExpiryDate(7),
            status_reason: "API key expires in 7 days",
        },
    ],
]);

export const getBankConnections = async (req: Request, res: Response) => {
    log("GET /bank-connections");
    res.status(200).json({
        connections: Array.from(bankConnections.values()),
    });
};

export const upsertBankConnection = async (req: Request, res: Response) => {
    const body = req.body || {};
    const bankName = typeof body.bank_name === "string" ? body.bank_name.trim() : "";

    if (!bankName) {
        return res.status(400).json({
            error: "bank_name is required",
        });
    }

    const rawId = typeof body.id === "string" ? body.id.trim() : "";
    const id =
        rawId ||
        `conn-${bankName.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "bank"}-${Date.now().toString().slice(-4)}`;

    const rawStatus =
        typeof body.status === "string" ? body.status.trim().toLowerCase() : "connected";
    const status: BankConnectionStatus = VALID_STATUSES.has(rawStatus as BankConnectionStatus)
        ? (rawStatus as BankConnectionStatus)
        : "connected";

    const expiresOn =
        typeof body.expires_on === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.expires_on.trim())
            ? body.expires_on.trim()
            : defaultExpiryDate(365);

    const statusReason =
        typeof body.status_reason === "string" && body.status_reason.trim()
            ? body.status_reason.trim()
            : "API key configured in Chiizu Portal";

    // Note: body.api_key is intentionally not persisted or returned in metadata responses
    const record: BankConnectionRecord = {
        id,
        bank_name: bankName,
        status,
        expires_on: expiresOn,
        status_reason: statusReason,
    };

    bankConnections.set(id, record);
    log(`POST /bank-connections -> upserted ${id} (${bankName}, ${status})`);

    return res.status(200).json({
        connection: record,
    });
};

export const disconnectBankConnection = async (req: Request, res: Response) => {
    const idParam = req.params.id;
    const id = Array.isArray(idParam) ? idParam[0] : idParam;
    const existing = id ? bankConnections.get(id) : undefined;

    if (!existing) {
        return res.status(404).json({ error: "Bank connection not found" });
    }

    const updated: BankConnectionRecord = {
        ...existing,
        status: "disconnected",
        status_reason: "Disconnected by business admin in Chiizu Portal",
    };
    bankConnections.set(id, updated);
    log(`POST /bank-connections/${id}/disconnect -> disconnected`);

    return res.status(200).json({
        connection: updated,
    });
};
