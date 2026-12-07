/**
 * Browser notification tests (F-225): a VAPID key pair made for these tests only (scripts/vapid-keys.mjs). It is not
 * used by any real server; the tests never reach a real push service (the browser's subscribe call is stood in).
 */
export const TEST_VAPID_PUBLIC_KEY =
  "BCG5-V09StzsGzk9GLfJa_ojtm8_qRxeT576dyP_Trf5EzyFZqvR95vOdM84HCaXo0FrUmJewjFj03VM1DXAsp4";
export const TEST_VAPID_PRIVATE_KEY = "8FSOfTHqRrSqAGjDXArb8Ak8jQgOmsw1X0SWHstbFMg";
