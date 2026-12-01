import mongoose from 'mongoose';

/**
 * Executes `fn(session)` inside a MongoDB ACID transaction when connected to a
 * replica set / Atlas cluster. Falls back to `fn(null)` on standalone instances
 * or disconnected unit-test environments so all environments behave safely.
 */
export async function runInTransaction(fn) {
  if (mongoose.connection?.readyState !== 1 || typeof mongoose.startSession !== 'function') {
    return fn(null);
  }
  let session = null;
  try {
    session = await mongoose.startSession();
    let result;
    await session.withTransaction(async () => {
      result = await fn(session);
    });
    return result;
  } catch (err) {
    const msg = String(err?.message || '');
    if (
      err?.code === 20 ||
      err?.codeName === 'IllegalOperation' ||
      /Transaction numbers are only allowed on a replica set/i.test(msg) ||
      /sessions are not supported/i.test(msg)
    ) {
      return fn(null);
    }
    throw err;
  } finally {
    if (session) {
      await session.endSession().catch(() => {});
    }
  }
}
