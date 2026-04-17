"use client";

import { Star } from "lucide-react";
import { cn } from "@/lib/utils";

const RATING_COLORS = [
  "text-red-500",      // 1 star
  "text-orange-500",   // 2 stars
  "text-yellow-400",   // 3 stars
  "text-lime-500",     // 4 stars
  "text-emerald-500",  // 5 stars
];

interface StarRatingProps {
  readonly rating: number;
  readonly onRate?: (rating: number) => void;
  readonly interactive?: boolean;
  readonly className?: string;
  readonly size?: "sm" | "md" | "lg";
}

export function StarRating({ 
  rating, 
  onRate, 
  interactive = false, 
  className,
  size = "md" 
}: StarRatingProps) {
  const iconSize = size === "sm" ? "h-4 w-4" : size === "lg" ? "h-8 w-8" : "h-6 w-6";
  const roundedRating = Math.round(rating);

  return (
    <div className={cn("flex items-center gap-1", className)}>
      {[1, 2, 3, 4, 5].map((star) => {
        const isFilled = star <= roundedRating;
        let colorClass = "text-muted-foreground/30";
        if (isFilled) {
          colorClass = RATING_COLORS[roundedRating - 1] || "text-yellow-400";
        }
        
        return (
          <button
            key={star}
            type="button"
            disabled={!interactive}
            onClick={() => onRate?.(star)}
            className={cn(
              "transition-all",
              interactive ? "hover:scale-110 cursor-pointer" : "cursor-default",
              colorClass
            )}
          >
            <Star className={cn(iconSize, isFilled && "fill-current")} />
          </button>
        );
      })}
    </div>
  );
}
