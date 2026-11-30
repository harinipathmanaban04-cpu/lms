import assert from 'assert';
import {
  calculateAttendedSeconds,
  recompute,
  PRESENT_RATIO,
  HEARTBEAT_TIMEOUT_MS,
  classWindowOpen,
} from '../services/attendance.js';

console.log('--- STARTING ATTENDANCE ENGINE VERIFICATION ---');

// Mock LiveClass: 60 minutes duration (09:45:00 to 10:45:00)
const baseTime = new Date('2026-11-26T09:45:00.000Z');
const mockClass = {
  _id: 'lc-1',
  title: 'Revision 2',
  startsAt: new Date(baseTime.getTime()),
  endsAt: new Date(baseTime.getTime() + 60 * 60000), // 60 min
  status: 'live',
};

// -------------------------------------------------------------
// Test 1: Interval Merging and Overlapping Session Prevention
// -------------------------------------------------------------
console.log('\n[Test 1] Multi-tab overlapping sessions should merge and not double-count');
{
  const sessions = [
    {
      sessionId: 's1',
      joinedAt: new Date('2026-11-26T09:45:00.000Z'),
      leftAt: new Date('2026-11-26T09:48:00.000Z'), // 3 min
    },
    {
      sessionId: 's2',
      joinedAt: new Date('2026-11-26T09:46:00.000Z'),
      leftAt: new Date('2026-11-26T09:48:00.000Z'), // 2 min overlapping
    },
  ];

  const totalSec = calculateAttendedSeconds(sessions, mockClass);
  console.log(`  Actual non-overlapping seconds: ${totalSec}s (${totalSec / 60} min)`);
  assert.strictEqual(totalSec, 180, 'Overlapping sessions must be merged to 180s (3 min), not 300s (5 min)!');
  console.log('  ✓ PASSED: Overlapping multi-tab sessions correctly merged to exactly 3 minutes.');
}

// -------------------------------------------------------------
// Scenario 1: Student joins and attends for 1 minute
// -------------------------------------------------------------
console.log('\n[Scenario 1] Student joins and attends for 1 minute');
{
  const att = {
    sessions: [
      {
        sessionId: 's1',
        joinedAt: new Date('2026-11-26T09:45:00.000Z'),
        leftAt: new Date('2026-11-26T09:46:00.000Z'),
      },
    ],
    totalSeconds: 0,
    status: 'absent',
  };

  recompute(att, mockClass, new Date('2026-11-26T09:55:00.000Z'));
  console.log(`  Duration: ${att.totalSeconds}s, Status: ${att.status}, InClass: ${att.inClass}`);
  assert.strictEqual(att.totalSeconds, 60, 'Should be 60 seconds (1 minute)');
  assert.strictEqual(att.status, 'partial', 'Should be partial');
  assert.strictEqual(att.inClass, false, 'inClass must be false after leave');
  console.log('  ✓ PASSED: 1 minute attendance recorded as Partial · 1 min');
}

// -------------------------------------------------------------
// Scenario 2: Student joins and attends for 3 minutes (Priya Scenario)
// -------------------------------------------------------------
console.log('\n[Scenario 2] Student joins and attends for 3 minutes (Priya scenario)');
{
  const att = {
    sessions: [
      {
        sessionId: 's-priya',
        joinedAt: new Date('2026-11-26T09:45:00.000Z'),
        leftAt: new Date('2026-11-26T09:48:00.000Z'),
      },
    ],
    totalSeconds: 0,
    status: 'absent',
  };

  // Check immediately after leave at 09:48
  recompute(att, mockClass, new Date('2026-11-26T09:48:00.000Z'));
  assert.strictEqual(att.totalSeconds, 180);
  assert.strictEqual(att.status, 'partial');
  assert.strictEqual(att.inClass, false);

  // Check 6 minutes later (09:54 - trainer opens modal)
  recompute(att, mockClass, new Date('2026-11-26T09:54:00.000Z'));
  console.log(`  Duration at 09:54: ${att.totalSeconds}s (${att.totalSeconds / 60} min), Status: ${att.status}, InClass: ${att.inClass}`);
  assert.strictEqual(att.totalSeconds, 180, 'Duration must NOT increase after leaving!');
  assert.strictEqual(att.status, 'partial', 'Status must remain Partial and NOT flip to Present!');
  assert.strictEqual(att.inClass, false, 'inClass must be false');

  // Check 1 hour later (10:45)
  recompute(att, mockClass, new Date('2026-11-26T10:45:00.000Z'));
  assert.strictEqual(att.totalSeconds, 180, 'Duration must remain 180s permanently');
  assert.strictEqual(att.status, 'partial', 'Status must remain partial permanently');
  console.log('  ✓ PASSED: Priya attendance strictly locked at Partial · 3 min across all timestamps.');
}

// -------------------------------------------------------------
// Scenario 3: Student attends long enough to qualify as Present (>= 75%)
// -------------------------------------------------------------
console.log('\n[Scenario 3] Student attends >= 75% of class duration');
{
  // 60 min class = 3600s. 75% = 2700s (45 min). Student attends 46 min (2760s).
  const att = {
    sessions: [
      {
        sessionId: 's-present',
        joinedAt: new Date('2026-11-26T09:45:00.000Z'),
        leftAt: new Date('2026-11-26T10:31:00.000Z'), // 46 min
      },
    ],
    totalSeconds: 0,
    status: 'absent',
  };

  recompute(att, mockClass, new Date('2026-11-26T10:35:00.000Z'));
  console.log(`  Duration: ${att.totalSeconds}s (${att.totalSeconds / 60} min), Status: ${att.status}`);
  assert.strictEqual(att.totalSeconds, 2760);
  assert.strictEqual(att.status, 'present', '46 min >= 45 min threshold, status must be present');
  console.log('  ✓ PASSED: Student successfully qualifies as Present under 75% rule.');
}

// -------------------------------------------------------------
// Scenario 4: Student joins but leaves immediately (3 seconds)
// -------------------------------------------------------------
console.log('\n[Scenario 4] Student joins but leaves immediately (3 seconds)');
{
  const att = {
    sessions: [
      {
        sessionId: 's-quick',
        joinedAt: new Date('2026-11-26T09:45:00.000Z'),
        leftAt: new Date('2026-11-26T09:45:03.000Z'), // 3s
      },
    ],
    totalSeconds: 0,
    status: 'absent',
  };

  recompute(att, mockClass, new Date('2026-11-26T09:50:00.000Z'));
  console.log(`  Duration: ${att.totalSeconds}s, Status: ${att.status}`);
  assert.strictEqual(att.totalSeconds, 3);
  assert.strictEqual(att.status, 'partial');
  assert.strictEqual(att.inClass, false);
  console.log('  ✓ PASSED: Immediate leave records exact 3 seconds and stops.');
}

// -------------------------------------------------------------
// Scenario 5: Student never joins the class
// -------------------------------------------------------------
console.log('\n[Scenario 5] Student never joins the class');
{
  const att = {
    sessions: [],
    totalSeconds: 0,
    status: 'absent',
  };

  recompute(att, mockClass, new Date('2026-11-26T10:00:00.000Z'));
  console.log(`  Duration: ${att.totalSeconds}s, Status: ${att.status}, InClass: ${att.inClass}`);
  assert.strictEqual(att.totalSeconds, 0);
  assert.strictEqual(att.status, 'absent');
  assert.strictEqual(att.inClass, false);
  console.log('  ✓ PASSED: Non-joining student remains Absent · 0s.');
}

// -------------------------------------------------------------
// Scenario 6: Student disconnects due to network failure (heartbeats stop)
// -------------------------------------------------------------
console.log('\n[Scenario 6] Student disconnects due to network failure without leave event');
{
  // Student joined at 09:45:00, last heartbeat at 09:47:30 (2.5 min in)
  const att = {
    sessions: [
      {
        sessionId: 's-crash',
        joinedAt: new Date('2026-11-26T09:45:00.000Z'),
        leftAt: null, // open session because browser crashed
        lastHeartbeatAt: new Date('2026-11-26T09:47:30.000Z'),
      },
    ],
    totalSeconds: 0,
    status: 'absent',
  };

  // Trainer checks at 09:55:00 (10 minutes after start)
  recompute(att, mockClass, new Date('2026-11-26T09:55:00.000Z'), true);
  console.log(`  Auto-closed session leftAt: ${att.sessions[0].leftAt.toISOString()}`);
  console.log(`  Duration: ${att.totalSeconds}s (${att.totalSeconds / 60} min), Status: ${att.status}, InClass: ${att.inClass}`);
  assert.strictEqual(att.totalSeconds, 150, 'Duration must stop at last heartbeat (150s = 2.5 min), NOT 10 min!');
  assert.strictEqual(att.inClass, false, 'inClass must be false after heartbeat timeout');
  assert.strictEqual(att.status, 'partial');
  assert.ok(att.sessions[0].leftAt, 'leftAt must be set to last heartbeat');
  console.log('  ✓ PASSED: Stale session auto-finalized at last verified heartbeat time.');
}

// -------------------------------------------------------------
// Scenario 7: Student reconnects after temporary disconnection
// -------------------------------------------------------------
console.log('\n[Scenario 7] Student reconnects after 2 minutes disconnection gap');
{
  // Session 1: 09:45 to 09:46 (1 min).
  // Disconnected gap: 09:46 to 09:48 (2 min).
  // Session 2: 09:48 to 09:50 (2 min).
  const att = {
    sessions: [
      {
        sessionId: 's1',
        joinedAt: new Date('2026-11-26T09:45:00.000Z'),
        leftAt: new Date('2026-11-26T09:46:00.000Z'),
      },
      {
        sessionId: 's2',
        joinedAt: new Date('2026-11-26T09:48:00.000Z'),
        leftAt: new Date('2026-11-26T09:50:00.000Z'),
      },
    ],
    totalSeconds: 0,
    status: 'absent',
  };

  recompute(att, mockClass, new Date('2026-11-26T09:55:00.000Z'));
  console.log(`  Duration: ${att.totalSeconds}s (${att.totalSeconds / 60} min), Status: ${att.status}`);
  assert.strictEqual(att.totalSeconds, 180, 'Total should be 60s + 120s = 180s (3 min)');
  assert.strictEqual(att.status, 'partial');
  console.log('  ✓ PASSED: Disconnected gap was not counted, duration accurately accumulated.');
}

// -------------------------------------------------------------
// Scenario 8: Trainer ends class / Class ends while students connected
// -------------------------------------------------------------
console.log('\n[Scenario 8] Class ends while students are connected');
{
  const shortClass = {
    _id: 'lc-short',
    title: 'Short Lab',
    startsAt: new Date('2026-11-26T09:45:00.000Z'),
    endsAt: new Date('2026-11-26T10:00:00.000Z'), // 15 min class
    status: 'completed',
  };

  // Student joined at 09:45, was sending heartbeats, but kept tab open until 10:30
  const att = {
    sessions: [
      {
        sessionId: 's-open',
        joinedAt: new Date('2026-11-26T09:45:00.000Z'),
        leftAt: null,
        lastHeartbeatAt: new Date('2026-11-26T10:30:00.000Z'),
      },
    ],
    totalSeconds: 0,
    status: 'absent',
  };

  recompute(att, shortClass, new Date('2026-11-26T10:30:00.000Z'), true);
  console.log(`  Duration: ${att.totalSeconds}s (${att.totalSeconds / 60} min), Status: ${att.status}`);
  assert.strictEqual(att.totalSeconds, 900, 'Duration must be capped at class endsAt (15 min = 900s)');
  assert.strictEqual(att.status, 'present', 'Attended full class, so present');
  assert.strictEqual(att.inClass, false, 'Class is completed, so inClass is false');
  console.log('  ✓ PASSED: Duration strictly capped at class end time.');
}

// -------------------------------------------------------------
// Scenario 9: Student refreshes browser during live class
// -------------------------------------------------------------
console.log('\n[Scenario 9] Student refreshes browser during live class');
{
  // Student joined at 09:45:00. Heartbeat at 09:46:00.
  // Refreshed at 09:46:01 (reconnects at 09:46:03 within timeout).
  const session = {
    sessionId: 's-active',
    joinedAt: new Date('2026-11-26T09:45:00.000Z'),
    leftAt: null,
    lastHeartbeatAt: new Date('2026-11-26T09:46:00.000Z'),
  };

  // Simulate refresh reconnect check
  const reconnectTime = new Date('2026-11-26T09:46:03.000Z');
  const lastActive = session.lastHeartbeatAt.getTime();
  const gap = reconnectTime.getTime() - lastActive;
  assert.ok(gap <= HEARTBEAT_TIMEOUT_MS, 'Reconnect within heartbeat timeout preserves session');

  // Update heartbeat on the active session
  session.lastHeartbeatAt = reconnectTime;

  // Leaves at 09:48:00
  session.leftAt = new Date('2026-11-26T09:48:00.000Z');

  const att = {
    sessions: [session],
    totalSeconds: 0,
    status: 'absent',
  };

  recompute(att, mockClass, new Date('2026-11-26T09:50:00.000Z'));
  console.log(`  Duration: ${att.totalSeconds}s (${att.totalSeconds / 60} min), Status: ${att.status}`);
  assert.strictEqual(att.totalSeconds, 180, 'Must be exactly 3 minutes without duplicate session');
  console.log('  ✓ PASSED: Page refresh handled cleanly without duplicate sessions.');
}

// -------------------------------------------------------------
// Scenario 10: Two students simultaneously with different durations
// -------------------------------------------------------------
console.log('\n[Scenario 10] Two students simultaneously: Priya (3 min) vs John (46 min)');
{
  const priyaAtt = {
    student: 'priya-id',
    sessions: [{ joinedAt: new Date('2026-11-26T09:45:00.000Z'), leftAt: new Date('2026-11-26T09:48:00.000Z') }],
    totalSeconds: 0,
    status: 'absent',
  };

  const johnAtt = {
    student: 'john-id',
    sessions: [{ joinedAt: new Date('2026-11-26T09:45:00.000Z'), leftAt: new Date('2026-11-26T10:31:00.000Z') }],
    totalSeconds: 0,
    status: 'absent',
  };

  const checkTime = new Date('2026-11-26T10:35:00.000Z');
  recompute(priyaAtt, mockClass, checkTime);
  recompute(johnAtt, mockClass, checkTime);

  console.log(`  Priya -> Duration: ${priyaAtt.totalSeconds}s (${priyaAtt.totalSeconds / 60} min), Status: ${priyaAtt.status}, InClass: ${priyaAtt.inClass}`);
  console.log(`  John  -> Duration: ${johnAtt.totalSeconds}s (${johnAtt.totalSeconds / 60} min), Status: ${johnAtt.status}, InClass: ${johnAtt.inClass}`);

  assert.strictEqual(priyaAtt.totalSeconds, 180);
  assert.strictEqual(priyaAtt.status, 'partial');
  assert.strictEqual(priyaAtt.inClass, false);

  assert.strictEqual(johnAtt.totalSeconds, 2760);
  assert.strictEqual(johnAtt.status, 'present');
  assert.strictEqual(johnAtt.inClass, false);

  console.log('  ✓ PASSED: Multiple students tracked completely independently and accurately.');
}

console.log('\n======================================================');
console.log('ALL 10 ATTENDANCE SCENARIOS PASSED WITH 100% ACCURACY!');
console.log('======================================================\n');
