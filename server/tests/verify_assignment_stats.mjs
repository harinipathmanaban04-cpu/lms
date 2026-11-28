import assert from 'node:assert/strict';
import { calculateAssignmentStats } from '../routes/assignments.js';

console.log('--- Testing calculateAssignmentStats ---');

// Case 1: 1 assigned student, 1 evaluated submission (the reported bug scenario)
{
  const assignment = { _id: 'a1', maxMarks: 50, passingMarks: 25, deadline: new Date(Date.now() + 86400000) };
  const submissions = [{
    student: 's1',
    isDraft: false,
    status: 'evaluated',
    marks: 50,
    submittedAt: new Date(),
  }];
  const assignedStudentIds = ['s1'];
  const stats = calculateAssignmentStats(assignment, submissions, assignedStudentIds);

  console.log('Case 1 (1 evaluated):', stats);
  assert.equal(stats.assignedStudents, 1, 'assignedStudents should be 1');
  assert.equal(stats.submittedCount, 1, 'submittedCount MUST be 1 (evaluated is a valid submission)');
  assert.equal(stats.totalSubmissions, 1, 'totalSubmissions MUST be 1');
  assert.equal(stats.submitted, 1, 'submitted MUST be 1');
  assert.equal(stats.evaluatedCount, 1, 'evaluatedCount should be 1');
  assert.equal(stats.pendingCount, 0, 'pendingCount should be 0');
  assert.equal(stats.passedCount, 1, 'passedCount should be 1');
  assert.equal(stats.failedCount, 0, 'failedCount should be 0');
  assert.equal(stats.overdueCount, 0, 'overdueCount should be 0');
}

// Case 2: 1 assigned student, not yet submitted
{
  const assignment = { _id: 'a2', maxMarks: 50, passingMarks: 25, deadline: new Date(Date.now() + 86400000) };
  const submissions = [];
  const assignedStudentIds = ['s1'];
  const stats = calculateAssignmentStats(assignment, submissions, assignedStudentIds);

  console.log('Case 2 (0 submitted):', stats);
  assert.equal(stats.assignedStudents, 1, 'assignedStudents should be 1');
  assert.equal(stats.submittedCount, 0, 'submittedCount should be 0');
  assert.equal(stats.totalSubmissions, 0, 'totalSubmissions should be 0');
  assert.equal(stats.pendingCount, 1, 'pendingCount should be 1');
  assert.equal(stats.evaluatedCount, 0, 'evaluatedCount should be 0');
}

// Case 3: Student submitted who was edge-case reassigned (not initially in assignedStudentIds)
{
  const assignment = { _id: 'a3', maxMarks: 100, passingMarks: 40 };
  const submissions = [{
    student: { _id: 's_reassigned' },
    isDraft: false,
    status: 'evaluated',
    marks: 85,
    submittedAt: new Date(),
  }];
  const assignedStudentIds = []; // empty from initial list
  const stats = calculateAssignmentStats(assignment, submissions, assignedStudentIds);

  console.log('Case 3 (reassigned student submission):', stats);
  assert.equal(stats.assignedStudents, 1, 'assignedStudents should include the submitted student');
  assert.equal(stats.submittedCount, 1, 'submittedCount should be 1');
  assert.equal(stats.totalSubmissions, 1, 'totalSubmissions should be 1');
  assert.equal(stats.evaluatedCount, 1, 'evaluatedCount should be 1');
}

// Case 4: Overdue check - past deadline, evaluated vs unsubmitted
{
  const assignment = { _id: 'a4', maxMarks: 50, passingMarks: 25, deadline: new Date(Date.now() - 86400000) };
  const submissions = [{
    student: 's1',
    isDraft: false,
    status: 'evaluated',
    marks: 40,
    submittedAt: new Date(Date.now() - 90000000),
  }];
  const assignedStudentIds = ['s1', 's2']; // s1 submitted, s2 did not
  const stats = calculateAssignmentStats(assignment, submissions, assignedStudentIds);

  console.log('Case 4 (overdue check):', stats);
  assert.equal(stats.assignedStudents, 2, 'assignedStudents should be 2');
  assert.equal(stats.submittedCount, 1, 'submittedCount should be 1');
  assert.equal(stats.pendingCount, 1, 'pendingCount should be 1 (s2 pending)');
  assert.equal(stats.overdueCount, 1, 'overdueCount should be 1 (s2 overdue)');
  assert.equal(stats.evaluatedCount, 1, 'evaluatedCount should be 1');
}

console.log('All calculateAssignmentStats tests PASSED successfully!');
