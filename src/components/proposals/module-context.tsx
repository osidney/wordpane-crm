"use client";
import { createContext, useContext } from "react";

export const ProposalsModuleContext = createContext(false);
export function useProposalsEnabled() {
  return useContext(ProposalsModuleContext);
}
