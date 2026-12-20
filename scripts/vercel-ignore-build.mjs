import { execFileSync } from 'node:child_process';

const previousSha = process.env.VERCEL_GIT_PREVIOUS_SHA;

if (!previousSha) {
  process.exit(1);
}

try {
  execFileSync('git', ['diff', '--quiet', previousSha, 'HEAD', '--', '.', ':(exclude)desk'], {
    stdio: 'ignore',
  });
  process.exit(0);
} catch {
  process.exit(1);
}
