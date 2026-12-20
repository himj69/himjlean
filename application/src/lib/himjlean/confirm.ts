// La suppression d'un projet ou d'une organisation demande de retaper son nom.
export function nameConfirmed(typed: string, name: string) {
  const expected = name.trim();
  return expected.length > 0 && typed.trim() === expected;
}
