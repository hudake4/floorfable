"use client";

import { catchError } from "next/error";

export const HideIfBroken = catchError(() => null);
