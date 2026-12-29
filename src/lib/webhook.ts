export interface WebhookDispatchResult {
  delivered: boolean;
  skipped: boolean;
  attempts: number;
  statusCode?: number;
  reason?: string;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Kirim payload webhook ke n8n secara non-blocking dengan retry 2x.
 * Tidak pernah melempar error ke caller agar proses kasir tetap lancar.
 */
export async function dispatchN8nWebhook(params: {
  webhookUrl: string | null | undefined;
  payload: Record<string, unknown>;
  secret?: string;
  maxRetries?: number;
  retryDelayMs?: number;
  fetchFn?: typeof fetch;
}): Promise<WebhookDispatchResult> {
  const url = params.webhookUrl?.trim();
  if (!url) {
    return {
      delivered: false,
      skipped: true,
      attempts: 0,
      reason: "n8n_webhook_url belum diatur pada profil kafe.",
    };
  }

  const secret = params.secret ?? process.env.N8N_WEBHOOK_SECRET ?? "";
  const maxRetries = params.maxRetries ?? 2;
  const retryDelayMs = params.retryDelayMs ?? 400;
  const fetchFn = params.fetchFn ?? fetch;

  let attempts = 0;
  let lastStatus: number | undefined;
  let lastReason = "Gagal mengirim webhook n8n";

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    attempts += 1;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);

    try {
      const response = await fetchFn(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(secret ? { "x-webhook-secret": secret } : {}),
        },
        body: JSON.stringify(params.payload),
        signal: controller.signal,
      });

      lastStatus = response.status;
      if (response.ok) {
        return {
          delivered: true,
          skipped: false,
          attempts,
          statusCode: response.status,
        };
      }

      lastReason = `n8n merespons HTTP ${response.status}`;
    } catch (err) {
      lastReason = err instanceof Error ? err.message : String(err);
    } finally {
      clearTimeout(timeout);
    }

    if (attempt < maxRetries) {
      await sleep(retryDelayMs * (attempt + 1));
    }
  }

  console.warn(`[n8nWebhook] Gagal setelah ${attempts} percobaan: ${lastReason}`);
  return {
    delivered: false,
    skipped: false,
    attempts,
    statusCode: lastStatus,
    reason: lastReason,
  };
}
