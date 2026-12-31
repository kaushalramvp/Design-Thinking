export const STALE_MS = 15000;
export function parseSerialLine(line) {
 const match = line.match(/Distance:\s*([\d.]+)\s*cm\s*\|\s*Water:\s*([\d.]+)%/i);
 if (match) {
  const distance = Number(match[1]), percent = Number(match[2]);
  if (Number.isFinite(distance) && distance >= 2 && distance <= 400 && Number.isFinite(percent) && percent >= 0 && percent <= 100)
   return { distance, percent: Math.round(percent), quality: "valid" };
  return { distance:null, percent:null, quality:"invalid" };
 }
 if (/No valid (distance )?reading|Invalid calibration|Sensor error/i.test(line)) return {distance:null,percent:null,quality:"invalid"};
 return null;
}
export function waterStatus(percent, low=20, high=90) {
 if (typeof percent !== "number" || !Number.isFinite(percent)) return "sensor_error";
 return percent < low ? "low" : percent >= high ? "high" : "normal";
}
export function displayStatus(reading, now, low=20, high=90) {
 if (!reading) return "waiting";
 if (now-reading.recorded_at > STALE_MS || reading.quality === "disconnected") return "offline";
 return reading.quality === "valid" ? waterStatus(reading.percent,low,high) : "sensor_error";
}
export function shouldAlert(previous,next,now,cooldown) {
 return ["low","high"].includes(next) && (next !== previous.last_alert_status || now-previous.last_alert_at >= cooldown*60000);
}
export function validateSettings(input) {
 if (typeof input.name !== "string" || !input.name.trim() || input.name.length>80) return "Enter a tank name (up to 80 characters).";
 if (typeof input.location !== "string" || input.location.length>120) return "Location must be under 120 characters.";
 if (!Number.isInteger(input.low) || !Number.isInteger(input.high) || input.low<1 || input.high>100 || input.low>=input.high) return "Use thresholds between 1 and 100, with low below near-full.";
 if (!Number.isInteger(input.cooldown) || input.cooldown<1 || input.cooldown>1440) return "Reminder interval must be 1–1440 minutes.";
 return null;
}
