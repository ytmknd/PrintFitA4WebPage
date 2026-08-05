import { describe, expect, it } from 'vitest';
import { Semaphore } from './concurrency.js';

describe('Semaphore (同時実行数制限)', () => {
  it('limit以下の同時取得はすぐに解決する', async () => {
    const sem = new Semaphore(2);
    const release1 = await sem.acquire();
    const release2 = await sem.acquire();
    expect(sem.pending).toBe(0);
    release1();
    release2();
  });

  it('limitを超える取得はキューで待機し、releaseされてから解決する', async () => {
    const sem = new Semaphore(1);
    const release1 = await sem.acquire();

    let secondAcquired = false;
    const secondAcquirePromise = sem.acquire().then((release) => {
      secondAcquired = true;
      return release;
    });

    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(secondAcquired).toBe(false);
    expect(sem.pending).toBe(1);

    release1();
    const release2 = await secondAcquirePromise;
    expect(secondAcquired).toBe(true);
    release2();
  });
});
