import type { IpcContext } from './context';

/**
 * Runs a native dialog operation while holding the shelf open.
 *
 * The obvious try/finally is easy to forget on one of the six pickers; keeping
 * it here guarantees `isDialogOpen` is released even when the dialog rejects,
 * so `hideOnBlur` never stays disabled until restart.
 */
export async function withDialogOpen<T>(ctx: IpcContext, run: () => Promise<T>): Promise<T> {
  ctx.setIsDialogOpen(true);
  try {
    return await run();
  } finally {
    ctx.setIsDialogOpen(false);
    ctx.showShelf();
  }
}
