"use client";
import { MotionConfig } from "motion/react";
import type { ReactNode } from "react";
import { Toaster } from "sonner";
import { OAuthCodeForwarder } from "./account";

export function Providers({ children }: { children: ReactNode }) {
  return (
    // "user": every Motion animation follows the phone's reduce-motion setting
    <MotionConfig reducedMotion="user">
      <OAuthCodeForwarder />
      {children}
      <Toaster position="top-center" richColors closeButton />
    </MotionConfig>
  );
}
