const chunks = [];
for await (const chunk of process.stdin) {
  chunks.push(chunk);
}

const input = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
const command = String(input.command ?? '');

const risky =
  /\bdrizzle-kit(?:\.js)?\s+push\b/i.test(command) ||
  /\bdb:push\b/i.test(command) ||
  /\bDROP\s+TABLE\b/i.test(command) ||
  /\bapply-proofing-schema\b/i.test(command);

if (risky) {
  process.stdout.write(
    JSON.stringify({
      permission: 'ask',
      user_message:
        'This command can rewrite or drop live database tables. Confirm before it runs.',
      agent_message:
        'A project hook blocked an unconfirmed schema push, DROP TABLE, or apply-proofing-schema command. Wait for approval, or use a non-destructive migration.',
    }),
  );
  process.exit(0);
}

process.stdout.write(JSON.stringify({ permission: 'allow' }));
