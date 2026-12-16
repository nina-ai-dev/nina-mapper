// The detector sees acceleration including gravity, in m/s². Trial values only.
function peakCounter() {
  let base, previous, armed = false, last = -Infinity;
  return (time, x, y, z) => {
    if (![time, x, y, z].every(Number.isFinite)) return false;
    const magnitude = Math.hypot(x, y, z);
    if (previous === undefined || time <= previous || time - previous > 500) {
      previous = time;
      base = magnitude;
      armed = false;
      last = -Infinity;
      return false;
    }
    const dt = time - previous;
    previous = time;
    base += (1 - Math.exp(-dt / 700)) * (magnitude - base);
    const signal = magnitude - base;
    if (signal < 0.3) armed = true;
    if (!armed || signal < 1.25) return false;
    armed = false;
    if (time - last < 320) return false;
    last = time;
    return true;
  };
}

function synthetic(count) {
  const pulse = peakCounter();
  let total = 0;
  for (let t = 0; t < 500 * (count + 1); t += 20) {
    const z = 9.81 + (t >= 500 ? 2 * Math.sin(2 * Math.PI * t / 500) : 0);
    if (pulse(t, 0, 0, z)) total++;
  }
  return total;
}
