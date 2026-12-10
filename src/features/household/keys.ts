export const householdKeys = {
  session: (userId: string) => ['household-session', userId] as const,
  members: (householdId: string) => ['household-members', householdId] as const,
  preferences: (householdId: string) => ['household-preferences', householdId] as const,
};
