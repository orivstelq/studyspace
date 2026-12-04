// Cap bytes while streaming so a missing or inaccurate Content-Length cannot bypass the limit.
export async function readBoundedJson(message: Request | Response, limit: number): Promise<unknown> {
    const reader = message.body?.getReader();
    if (!reader) throw new Error("Expected a JSON body.");

    const decoder = new TextDecoder();
    let bytes = 0;
    let json = "";
    try {
        while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            bytes += value.byteLength;
            if (bytes > limit) {
                void reader.cancel().catch(() => undefined);
                throw new Error("JSON body exceeds the limit.");
            }
            json += decoder.decode(value, { stream: true });
        }
        return JSON.parse(json + decoder.decode());
    } finally {
        reader.releaseLock();
    }
}
