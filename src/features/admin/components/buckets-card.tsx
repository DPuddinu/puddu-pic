'use client';

import { useState, startTransition } from 'react';
import { Loader2, Plus } from 'lucide-react';
import { Button } from '@/shared/ui/button';
import { Input } from '@/shared/ui/input';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/shared/ui/card';
import { addR2BucketAction, listR2BucketsAction } from '@/features/admin/actions/buckets';
import { to } from '@/shared/lib/utils';

export type AdminBucket = {
  id: string;
  label: string;
  bucketName: string;
  usedBytes: number;
  limit: number;
  filling: boolean;
};

function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 ** 2) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 ** 3) return `${(bytes / 1024 ** 2).toFixed(2)} MB`;
  return `${(bytes / 1024 ** 3).toFixed(2)} GB`;
}

export function BucketsCard({
  buckets,
  onBucketsChange,
}: {
  readonly buckets: AdminBucket[];
  readonly onBucketsChange: (buckets: AdminBucket[]) => void;
}) {
  const [label, setLabel] = useState('');
  const [bucketName, setBucketName] = useState('');
  const [accountId, setAccountId] = useState('');
  const [accessKeyId, setAccessKeyId] = useState('');
  const [secretAccessKey, setSecretAccessKey] = useState('');
  const [isAdding, setIsAdding] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleAdd = () => {
    setIsAdding(true);
    setError(null);
    startTransition(async () => {
      const { error: addError } = await to(
        addR2BucketAction({
          label,
          bucketName,
          accountId,
          accessKeyId,
          secretAccessKey,
        }),
      );
      if (addError) {
        setError(addError.message);
        setIsAdding(false);
        return;
      }
      const next = await listR2BucketsAction();
      onBucketsChange(next);
      setLabel('');
      setBucketName('');
      setAccountId('');
      setAccessKeyId('');
      setSecretAccessKey('');
      setIsAdding(false);
    });
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>R2 Buckets</CardTitle>
        <CardDescription>
          New uploads fill the first bucket with space, then move to the next.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        <ul className="space-y-3">
          {buckets.map((bucket) => (
            <li key={bucket.id} className="rounded-lg border p-3">
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="truncate font-medium">{bucket.label}</p>
                  <p className="truncate text-xs text-muted-foreground">{bucket.bucketName}</p>
                </div>
                {bucket.filling ? (
                  <span className="shrink-0 text-xs font-medium text-primary">Filling</span>
                ) : null}
              </div>
              <p className="mt-2 text-sm text-muted-foreground">
                {formatBytes(bucket.usedBytes)} / {formatBytes(bucket.limit)}
              </p>
            </li>
          ))}
        </ul>
        <div className="space-y-3">
          <Input
            placeholder="Label"
            value={label}
            onChange={(event) => setLabel(event.target.value)}
          />
          <Input
            placeholder="Bucket name"
            value={bucketName}
            onChange={(event) => setBucketName(event.target.value)}
          />
          <Input
            placeholder="Account ID"
            value={accountId}
            onChange={(event) => setAccountId(event.target.value)}
          />
          <Input
            placeholder="Access key ID"
            value={accessKeyId}
            onChange={(event) => setAccessKeyId(event.target.value)}
          />
          <Input
            type="password"
            placeholder="Secret access key"
            value={secretAccessKey}
            onChange={(event) => setSecretAccessKey(event.target.value)}
            autoComplete="off"
          />
          {error ? <p className="text-sm text-destructive">{error}</p> : null}
          <Button className="w-full" type="button" disabled={isAdding} onClick={handleAdd}>
            {isAdding ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <Plus className="size-4 mr-2" />
            )}
            Add bucket
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
