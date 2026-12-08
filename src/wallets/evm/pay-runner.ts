/**
 * Sends a CRYPY payment from the connected wallet (X-26). Reviewed module: the only one besides the revoke and
 * sign-in runners allowed to ask the wallet for anything (eslint.config.mjs). It sends exactly the transaction
 * `buildPayment` checked (treasury, coin, amount), only after the person pressed "Pay" and confirmed in their wallet,
 * and only from the signed-in wallet.
 */
import type { Config } from "wagmi";
import { getConnection, sendTransaction, switchChain } from "wagmi/actions";
import type { PayOutcome } from "../types";
import { type PayQuote, buildPayment } from "./payment";
import { withAnswerTimeout } from "./wallet-add";
import { answerOrGiveUp } from "./wallet-wait";

function isRejection(error: unknown): boolean {
  let e = error as { name?: string; code?: number; cause?: unknown } | undefined;
  for (let i = 0; e && i < 5; i++) {
    if (e.name === "UserRejectedRequestError" || e.code === 4001) return true;
    e = e.cause as typeof e;
  }
  return false;
}

export async function runPayment(config: Config, quote: PayQuote): Promise<PayOutcome> {
  let tx;
  try {
    tx = buildPayment(quote);
  } catch {
    return { status: "failed" };
  }
  const connection = getConnection(config);
  if (connection.status !== "connected" || !connection.address) return { status: "wrong-account", connected: null };
  if (connection.address.toLowerCase() !== quote.payer.toLowerCase())
    return { status: "wrong-account", connected: connection.address };
  if (connection.chainId !== tx.chainId) {
    try {
      await withAnswerTimeout(switchChain(config, { chainId: tx.chainId as never }));
    } catch {
      return { status: "wrong-network" };
    }
  }
  // A phone wallet may pay and never send the hash back: after a while (or soon after coming back to the page) the
  // page stops waiting and asks for the transaction hash instead (the payment is then checked from that hash).
  const answer = await answerOrGiveUp(
    sendTransaction(config, {
      chainId: tx.chainId as never,
      account: connection.address,
      to: tx.to,
      value: tx.value,
      data: tx.data,
    }),
    { ms: 180_000, graceMs: 20_000 },
  );
  if (answer.status === "answer") return { status: "sent", hash: answer.value };
  if (answer.status === "error") return isRejection(answer.error) ? { status: "rejected" } : { status: "failed" };
  return { status: "no-answer" };
}
