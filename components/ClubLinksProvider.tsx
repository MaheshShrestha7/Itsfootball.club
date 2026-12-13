'use client';

import React, { createContext, useContext } from 'react';
import type { ClubLink } from '@/lib/club-links';

// The public clubs, sent from the server so opponent links are in the HTML search engines read
const ClubLinksContext = createContext<ClubLink[]>([]);

export function ClubLinksProvider({ clubs, children }: { clubs: ClubLink[]; children: React.ReactNode }) {
  return <ClubLinksContext.Provider value={clubs}>{children}</ClubLinksContext.Provider>;
}

export const useClubLinks = () => useContext(ClubLinksContext);
