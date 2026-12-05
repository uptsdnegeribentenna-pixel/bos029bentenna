export async function safeParseJsonResponse<T = Record<string, unknown>>(
  resp: Response
): Promise<T> {
  const rawText = await resp.text();
  let parsed: unknown = null;

  if (rawText.trim()) {
    try {
      parsed = JSON.parse(rawText);
    } catch {
      const preview = rawText.replace(/\s+/g, ' ').trim().slice(0, 120);
      if (resp.status === 413 || /too large|payload/i.test(preview)) {
        throw new Error(
          'Ukuran file PDF melebihi batas permintaan server. Sistem akan memproses secara terpisah per file.'
        );
      }
      throw new Error(
        `Respons server tidak valid (HTTP ${resp.status || 500}). Pastikan ukuran file PDF tidak terlalu besar atau coba ekstrak lokal.`
      );
    }
  }

  if (!resp.ok) {
    const errObj = parsed as { error?: string } | null;
    throw new Error(errObj?.error || `Permintaan gagal (HTTP ${resp.status}).`);
  }

  return (parsed ?? {}) as T;
}
