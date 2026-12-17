/* Send a message the person writes for you: the phone's share sheet (WhatsApp,
   SMS ...), else WhatsApp Web. true: sent, null: closed without sending,
   false: the share failed. */
export async function shareText(text) {
  if (typeof navigator !== "undefined" && navigator.share) {
    try {
      await navigator.share({ text });
      return true;
    } catch (err) {
      return err?.name !== "AbortError" ? false : null;
    }
  }
  window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, "_blank", "noopener");
  return true;
}
