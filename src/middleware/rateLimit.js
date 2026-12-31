class RateLimiter {
  constructor({ perIpPerHour = 25, dailyTotal = 300 } = {}) {
    this.perIpPerHour = perIpPerHour;
    this.dailyTotal = dailyTotal;
    this.ipBuckets = new Map();
    this.dailyCounter = { date: this._today(), count: 0 };
  }

  _today() {
    return new Date().toISOString().slice(0, 10);
  }

  check(ip, isByok = false) {
    // Users bringing their own API key bypass the shared server quota
    if (isByok) {
      return { allowed: true, remaining: this.perIpPerHour };
    }

    const now = Date.now();
    const hourAgo = now - 60 * 60 * 1000;
    const today = this._today();

    if (this.dailyCounter.date !== today) {
      this.dailyCounter = { date: today, count: 0 };
    }

    if (this.dailyCounter.count >= this.dailyTotal) {
      return {
        allowed: false,
        reason: '今日公共演示配额已用完，你可以在右上角设置中填入自己的 API Key 继续体验。',
        remaining: 0,
      };
    }

    const key = ip || 'unknown';
    const timestamps = (this.ipBuckets.get(key) || []).filter((ts) => ts > hourAgo);
    if (timestamps.length >= this.perIpPerHour) {
      return {
        allowed: false,
        reason: `当前 IP 每小时最多生成 ${this.perIpPerHour} 次，请稍后再试或填入自定义 API Key。`,
        remaining: 0,
      };
    }

    timestamps.push(now);
    this.ipBuckets.set(key, timestamps);
    this.dailyCounter.count += 1;

    return {
      allowed: true,
      remaining: Math.max(0, this.perIpPerHour - timestamps.length),
    };
  }
}

module.exports = { RateLimiter };
