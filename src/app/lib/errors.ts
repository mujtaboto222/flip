// User-facing text for errors from our callable Functions. Their messages are written for users;
// the SDK may append a status such as " [400]", which is removed. Anything else gets the fallback.
export function fnMessage(e: unknown, fallback: string): string {
  const err = e as { code?: string; message?: string };
  if (!err?.code?.startsWith('functions/') || err.code === 'functions/internal' || !err.message) return fallback;
  return err.message.replace(/\s*\[\d{3}\]\s*$/, '');
}
