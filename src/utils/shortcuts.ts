export interface ShortcutInfo {
  category: string;
  keys: string;
  description: string;
}

/** Liste de référence des raccourcis de l'application, affichée dans le
 * panneau Paramètres. Les raccourcis "Personne sélectionnée" ne se
 * déclenchent que lorsqu'une personne est sélectionnée et que le focus
 * n'est pas dans un champ de texte (cf. SidePanel.tsx). */
export const SHORTCUTS: ShortcutInfo[] = [
  { category: "Général", keys: "Ctrl/Cmd + S", description: "Enregistrer" },
  { category: "Général", keys: "Ctrl/Cmd + Z", description: "Annuler" },
  { category: "Général", keys: "Ctrl/Cmd + Maj + Z (ou Ctrl/Cmd + Y)", description: "Rétablir" },
  { category: "Déplacement dans l'arbre", keys: "Molette", description: "Zoomer / dézoomer" },
  { category: "Déplacement dans l'arbre", keys: "Clic gauche + glisser", description: "Déplacer la vue" },
  { category: "Déplacement dans l'arbre", keys: "Maj + glisser, ou clic molette + glisser", description: "Déplacer la vue (alternatives)" },
  { category: "Personne sélectionnée", keys: "P", description: "Ajouter les parents" },
  { category: "Personne sélectionnée", keys: "F", description: "Ajouter un frère / une sœur" },
  { category: "Personne sélectionnée", keys: "C", description: "Ajouter un·e conjoint·e" },
  { category: "Personne sélectionnée", keys: "E", description: "Ajouter un enfant" },
  { category: "Personne sélectionnée", keys: "Suppr ou Retour arrière", description: "Supprimer la personne (avec confirmation)" },
];
