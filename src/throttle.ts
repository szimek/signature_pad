/* eslint-disable @typescript-eslint/no-explicit-any, @typescript-eslint/no-this-alias */
// Slightly simplified version of http://stackoverflow.com/a/27078401/815507

export function throttle(
  fn: (...args: any[]) => any,
  getWait: () => number,
): { (this: any, ...args: any[]): any; cancel(): void } {
  let previous = 0;
  let timeout: number | null = null;
  let result: any;
  let storedContext: any;
  let storedArgs: any[];

  const later = (): void => {
    previous = Date.now();
    timeout = null;
    result = fn.apply(storedContext, storedArgs);

    if (!timeout) {
      storedContext = null;
      storedArgs = [];
    }
  };

  function wrapper(this: any, ...args: any[]): any {
    const now = Date.now();
    const wait = getWait();
    const remaining = wait - (now - previous);

    storedContext = this;
    storedArgs = args;

    if (!(wait > 0) || remaining <= 0 || remaining > wait) {
      if (timeout) {
        window.clearTimeout(timeout);
        timeout = null;
      }

      previous = now;
      result = fn.apply(storedContext, storedArgs);

      if (!timeout) {
        storedContext = null;
        storedArgs = [];
      }
    } else if (!timeout) {
      timeout = window.setTimeout(later, remaining);
    }

    return result;
  }

  wrapper.cancel = (): void => {
    if (timeout) {
      window.clearTimeout(timeout);
      timeout = null;
    }

    previous = 0;
    storedContext = null;
    storedArgs = [];
  };

  return wrapper;
}
