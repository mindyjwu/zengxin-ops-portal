/** 部署到 GitHub Pages 的流程設定：偶發失敗時自動重試一次，連續推送時排隊，且兩次都失敗才算失敗。 */
const fs = require('fs');
const path = require('path');
const yaml = require('js-yaml');

const wf = yaml.load(fs.readFileSync(path.join(__dirname, '../.github/workflows/deploy.yml'), 'utf8'));
const steps = wf.jobs.deploy.steps;
const byId = id => steps.find(s => s.id === id);

describe('Pages deploy workflow', () => {
  test('queues overlapping deploys instead of running them together or cancelling the one in progress', () => {
    expect(wf.concurrency).toEqual({ group: 'pages', 'cancel-in-progress': false });
  });

  test('the first deploy attempt is allowed to fail, and only a failed first attempt triggers the wait and the retry', () => {
    const first = byId('deployment'), retry = byId('deployment_retry');
    expect(first.uses).toMatch(/^actions\/deploy-pages@v4$/); expect(first['continue-on-error']).toBe(true);
    expect(retry.uses).toBe(first.uses);
    expect(retry.if).toBe("steps.deployment.outcome == 'failure'");
    const wait = steps[steps.indexOf(retry) - 1];
    expect(wait.run).toMatch(/sleep \d+/); expect(wait.if).toBe(retry.if);
    expect(steps.indexOf(first)).toBeLessThan(steps.indexOf(wait));
  });

  test('the retry is not allowed to fail silently: a second failure fails the job', () => {
    expect(byId('deployment_retry')['continue-on-error']).toBeUndefined();
  });

  test('the environment URL comes from whichever attempt succeeded', () => {
    const url = wf.jobs.deploy.environment.url;
    expect(url).toContain('steps.deployment_retry.outputs.page_url'); expect(url).toContain('steps.deployment.outputs.page_url');
  });

  test('the files are uploaded once, before any deploy attempt', () => {
    const idx = n => steps.findIndex(s => s.name === n);
    expect(steps.filter(s => /upload-pages-artifact/.test(s.uses || '')).length).toBe(1);
    expect(idx('Upload artifact')).toBeLessThan(steps.indexOf(byId('deployment')));
  });
});
