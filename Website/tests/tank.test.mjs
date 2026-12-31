import test from "node:test";
import assert from "node:assert/strict";
import {parseSerialLine,waterStatus,displayStatus,shouldAlert,validateSettings} from "../lib/tank.mjs";
test("parses actual Arduino sketch output, including zero percent",()=>{
 assert.deepEqual(parseSerialLine("Distance: 15.0 cm | Water: 60% | Status: NORMAL\r"),{distance:15,percent:60,quality:"valid"});
 assert.equal(parseSerialLine("Distance: 30.0 cm | Water: 0% | Status: LOW").percent,0);
});
test("invalid measurements never become zero percent",()=>{
 assert.equal(parseSerialLine("No valid distance reading.").quality,"invalid");
 assert.equal(parseSerialLine("Invalid calibration: EMPTY must be greater than FULL.").percent,null);
 assert.equal(parseSerialLine("Distance: 0.0 cm | Water: 100% | Status: NEAR FULL").quality,"invalid");
 assert.equal(parseSerialLine("Distance: 30 cm | Water: 101%").quality,"invalid");
 assert.equal(parseSerialLine("Distance: 12.0 cm"),null);
});
test("threshold boundaries match the sketch",()=>{
 assert.equal(waterStatus(19),"low");assert.equal(waterStatus(20),"normal");
 assert.equal(waterStatus(89),"normal");assert.equal(waterStatus(90),"high");
});
test("missing, invalid, disconnected and stale readings have distinct states",()=>{
 assert.equal(displayStatus(null,20000),"waiting");
 assert.equal(displayStatus({quality:"valid",percent:0,recorded_at:10000},12000),"low");
 assert.equal(displayStatus({quality:"valid",percent:65,recorded_at:10000},26000),"offline");
 assert.equal(displayStatus({quality:"disconnected",recorded_at:10000},11000),"offline");
 assert.equal(displayStatus({quality:"invalid",recorded_at:10000},11000),"sensor_error");
});
test("email warnings are throttled, with different critical conditions allowed",()=>{
 const previous={last_alert_status:"low",last_alert_at:1000};
 assert.equal(shouldAlert(previous,"low",2000,30),false);
 assert.equal(shouldAlert(previous,"normal",2000,30),false);
 assert.equal(shouldAlert(previous,"high",2000,30),true);
 assert.equal(shouldAlert(previous,"low",1801000,30),true);
});
test("rejects invalid or reversed threshold settings",()=>{
 const base={name:"Test tank",location:"Lab",low:20,high:90,cooldown:30};
 assert.equal(validateSettings(base),null);
 assert.ok(validateSettings({...base,low:95}));
 assert.ok(validateSettings({...base,cooldown:0}));
 assert.ok(validateSettings({...base,name:""}));
});
