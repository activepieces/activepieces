import { expect, test } from '../../fixtures/run-approvals';
import runApproval from '../../fixtures/templates/run-approval.json';
import { RunApprovalsPage } from '../../pages/run-approvals.page';

test.describe('Run approvals', { tag: '@feature:run-approvals' }, () => {
  test('approve on the approval link and the run continues on the approve path', async ({ page, seed, runApprovals, flowRuns }) => {
    test.setTimeout(150000);
    const approvalPage = new RunApprovalsPage(page);
    const flow = await seed.flow({ template: runApproval, publish: true });
    const { approvalLink } = await runApprovals.startPausedRun(flow);

    await test.step('Approve on the approval link page', async () => {
      await approvalPage.open(approvalLink);
      await approvalPage.expectConfirmation(flow.flowName);
      await approvalPage.choose('Approve');
      await approvalPage.expectRecorded('You approved this request. You can close this page now.');
    });

    await test.step('See the run finish on the approve path', async () => {
      const [run] = await flowRuns.succeeded({ flowId: flow.flowId, count: 1 });
      expect(run.steps.step_2.output).toEqual({ approved: true });
      expect(run.steps.step_4?.output).toEqual({ path: 'approve' });
      expect(run.steps.step_5).toBeUndefined();
    });
  });

  test('disapprove on the approval link and the run takes the disapprove path', async ({ page, seed, runApprovals, flowRuns }) => {
    test.setTimeout(150000);
    const approvalPage = new RunApprovalsPage(page);
    const flow = await seed.flow({ template: runApproval, publish: true });
    const { approvalLink } = await runApprovals.startPausedRun(flow);

    await test.step('Disapprove on the approval link page', async () => {
      await approvalPage.open(approvalLink);
      await approvalPage.expectConfirmation(flow.flowName);
      await approvalPage.choose('Disapprove');
      await approvalPage.expectRecorded('You disapproved this request. You can close this page now.');
    });

    await test.step('See the run finish on the disapprove path', async () => {
      const [run] = await flowRuns.succeeded({ flowId: flow.flowId, count: 1 });
      expect(run.steps.step_2.output).toEqual({ approved: false });
      expect(run.steps.step_5?.output).toEqual({ path: 'disapprove' });
      expect(run.steps.step_4).toBeUndefined();
    });
  });

  test('an approval link asks for a confirmation before it resumes the run', async ({ page, request, seed, runApprovals, flowRuns }) => {
    test.setTimeout(150000);
    const approvalPage = new RunApprovalsPage(page);
    const flow = await seed.flow({ template: runApproval, publish: true });
    const { approvalLink } = await runApprovals.startPausedRun(flow);

    await test.step('A mail scanner opens the link, and the page still asks the person to confirm', async () => {
      const scanned = await request.get(approvalLink);
      expect(scanned.ok(), `The scanner call failed with ${scanned.status()}`).toBe(true);
      await approvalPage.open(approvalLink);
      await approvalPage.expectConfirmation(flow.flowName);
    });

    await test.step('Approve, and the used link says that it has an answer', async () => {
      await approvalPage.choose('Approve');
      await flowRuns.succeeded({ flowId: flow.flowId, count: 1 });
      await approvalPage.open(approvalLink);
      await approvalPage.expectAlreadyResponded();
    });
  });
});
