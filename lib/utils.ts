import { clsx, type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"
import { toast } from "sonner"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

export async function to<T>(
  promise: Promise<T>,
  toastOptions?: { duration?: number }
): Promise<{ data: T | null; error: Error | null }> {
  try {
    const data = await promise
    return { data, error: null }
  } catch (error) {
    const err = error instanceof Error ? error : new Error(String(error))
    toast.error(err.message, toastOptions)
    return {
      data: null,
      error: err,
    }
  }
}

export function handleError(error: unknown) {
  const err = error instanceof Error ? error : new Error(String(error))
  toast.error(err.message)
  return err
}
