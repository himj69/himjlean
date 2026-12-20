import type { Role } from "./roles";

// Documentation publique du MCP himjlean, affichée à la suite de la page produit.
// Chaque outil du serveur figure dans exactement un tableau : le test unitaire le vérifie.

// Zone de la page qui porte la documentation, et cible du bouton d'aide de l'espace connecté.
export const documentationId = "documentation";

export type DocGroupName = "Démarrer" | "Utiliser" | "Équipe" | "Référence";

// role : rôle minimum qui peut appeler l'outil. consent : l'agent demande votre accord avant d'agir.
export type DocTool = { name: string; role: Role; effect: string; consent?: boolean };
export type DocPrompt = { intent: string; prompt: string };
export type DocRight = { action: string; owner: string; admin: string; reader: string };
export type DocProblem = { symptom: string; cause: string; fix: string };

export type DocSection = {
  id: string;
  title: string;
  group: DocGroupName;
  intro: string[];
  tools?: DocTool[];
  prompts?: DocPrompt[];
  notes?: string[];
  rights?: DocRight[];
  problems?: DocProblem[];
  // Rubrique des mises à jour : son contenu vient du journal des versions du serveur.
  updates?: boolean;
};

export const documentationSections: DocSection[] = [
  {
    id: "installation",
    title: "Installation",
    group: "Démarrer",
    intro: [],
  },
  {
    id: "prise-en-main",
    title: "Prise en main",
    group: "Démarrer",
    intro: [
      "Votre agent travaille sur une organisation et un projet à la fois. Nommez-les une fois, il les garde pour la suite de la conversation.",
      "Chaque réponse rappelle votre rôle dans l’organisation, pour que l’agent ne vous propose que ce qu’il peut faire.",
    ],
    tools: [
      { name: "himjlean_list_organisations", role: "reader", effect: "Liste vos organisations avec votre rôle, le partage et le nombre de membres." },
      { name: "himjlean_select_organisation", role: "reader", effect: "Mémorise l’organisation de travail et oublie le projet déjà choisi." },
      { name: "himjlean_list_projects", role: "reader", effect: "Liste les projets de l’organisation mémorisée." },
      { name: "himjlean_find_projects", role: "reader", effect: "Cherche un projet par un fragment de son nom, dans toutes vos organisations." },
      { name: "himjlean_select_project", role: "reader", effect: "Mémorise le projet de travail, son organisation et votre rôle." },
      { name: "himjlean_get_project", role: "reader", effect: "Lit le nom, le résumé et l’organisation d’un projet." },
    ],
    prompts: [
      { intent: "Je veux voir mes organisations", prompt: "Liste mes organisations himjlean avec mon rôle dans chacune." },
      { intent: "Je veux travailler sur un projet", prompt: "Avec himjlean, sélectionne le projet Refonte du site et résume-moi son avancement." },
    ],
  },
  {
    id: "projets-et-taches",
    title: "Projets et tâches",
    group: "Utiliser",
    intro: [
      "Une tâche passe par cinq états : En attente, En cours, Validée en dev, Validée en prod et Abandonnée.",
      "Validée en prod fige la fiche, qui ne se modifie ni ne se supprime plus. Les passages en dev et en prod demandent votre accord explicite.",
    ],
    tools: [
      { name: "himjlean_list_tasks", role: "reader", effect: "Dix tâches à la fois, filtrées par état, priorité, date, description, ou par personne (attribuées à moi, que j’ai attribuées, créées par, réalisées par)." },
      { name: "himjlean_get_task", role: "reader", effect: "Lit une tâche en entier, avec sa réalisation, sa tâche source et son dernier modificateur." },
      { name: "himjlean_create_task", role: "admin", effect: "Crée une tâche En attente et l’attribue à un membre par son adresse e-mail.", consent: true },
      { name: "himjlean_update_task", role: "reader", effect: "Modifie les champs d’une tâche. Un Reader ne change que le temps passé, le résultat et la date de passage en dev de ses tâches.", consent: true },
      { name: "himjlean_set_task_status", role: "reader", effect: "Change l’état. Un Reader passe ses tâches entre En attente, En cours et Validée en dev, sans retour en arrière après dev.", consent: true },
      { name: "himjlean_delete_task", role: "admin", effect: "Supprime définitivement une tâche En attente, En cours ou Abandonnée.", consent: true },
      { name: "himjlean_find_similar_tasks", role: "reader", effect: "Cherche jusqu’à cinq tâches proches d’un titre envisagé, avant d’en créer une." },
    ],
    prompts: [
      { intent: "Je veux voir ce qui reste à faire", prompt: "Liste les tâches himjlean En attente et En cours de ce projet, par priorité." },
      { intent: "Je veux créer une tâche pour quelqu’un", prompt: "Crée une tâche himjlean « Corriger le tunnel d’inscription » et attribue-la à marie@exemple.fr." },
      { intent: "Je veux suivre ce que j’ai confié", prompt: "Montre-moi les tâches himjlean que j’ai attribuées à d’autres, avec leur état d’avancement." },
    ],
  },
  {
    id: "cadrage",
    title: "Cadrage stratégique",
    group: "Utiliser",
    intro: [
      "Le cadrage pose 17 questions sur votre produit, dont 12 prioritaires. L’agent les présente par groupes de cinq et propose trois réponses possibles à chaque fois.",
      "Un Admin ne répond pas directement : sa réponse devient une suggestion que le Propriétaire applique ou refuse.",
    ],
    tools: [
      { name: "himjlean_start_cadrage", role: "reader", effect: "Lance l’entretien et renvoie le premier groupe de questions, en continu, depuis le début ou sur une sélection." },
      { name: "himjlean_get_cadrage", role: "reader", effect: "Lit toutes les questions avec leur réponse, leur date, leur état et les suggestions en attente." },
      { name: "himjlean_save_cadrage_answers", role: "admin", effect: "Enregistre jusqu’à cinq réponses. Pour un Admin, chacune devient une suggestion.", consent: true },
      { name: "himjlean_review_cadrage_suggestion", role: "owner", effect: "Applique ou refuse la suggestion d’un Admin sur une question.", consent: true },
    ],
    prompts: [
      { intent: "Je veux lancer le cadrage", prompt: "Lance le cadrage stratégique himjlean de ce projet et pose-moi les questions une par une." },
      { intent: "Je veux traiter les suggestions", prompt: "Montre-moi les suggestions de cadrage himjlean en attente sur ce projet, puis applique celles que je valide." },
    ],
  },
  {
    id: "notifications",
    title: "Notifications",
    group: "Utiliser",
    intro: [
      "Vous êtes prévenu quand une tâche vous est attribuée, quand quelqu’un la modifie et quand elle passe en dev.",
      "Lister ne marque rien comme lu. L’agent commence sa réponse par le nombre de notifications non lues en tout, puis dans le projet sélectionné.",
    ],
    tools: [
      { name: "himjlean_list_notifications", role: "reader", effect: "Vingt notifications, les plus récentes d’abord, filtrables par organisation, par projet et par état de lecture." },
      { name: "himjlean_mark_notifications_read", role: "reader", effect: "Marque comme lues des notifications précises, ou toutes celles d’un filtre.", consent: true },
    ],
    prompts: [
      { intent: "Je veux savoir ce qui a bougé", prompt: "Montre-moi mes notifications himjlean non lues de ce projet." },
      { intent: "Je veux repartir à zéro", prompt: "Marque toutes mes notifications himjlean de ce projet comme lues." },
    ],
  },
  {
    id: "equipe-et-roles",
    title: "Équipe et rôles",
    group: "Équipe",
    intro: [
      "Une organisation partagée compte 10 membres au plus. Chaque membre est désigné par son adresse e-mail.",
      "L’agent lit l’équipe avant d’attribuer une tâche, pour retrouver l’adresse exacte à partir d’un prénom.",
    ],
    tools: [
      { name: "himjlean_get_team", role: "reader", effect: "Membres actifs avec leur adresse et leur rôle, votre rôle, et les invitations en attente pour le Propriétaire." },
      { name: "himjlean_set_member_role", role: "owner", effect: "Passe un membre en Admin ou en Reader. Ses tâches passées restent inchangées.", consent: true },
      { name: "himjlean_remove_member", role: "owner", effect: "Retire un membre. Ses tâches gardent son nom, barré, jusqu’à leur réattribution.", consent: true },
    ],
    prompts: [
      { intent: "Je veux connaître l’équipe", prompt: "Qui fait partie de mon organisation himjlean, et avec quel rôle ?" },
      { intent: "Je veux changer un rôle", prompt: "Passe marie@exemple.fr en Admin dans mon organisation himjlean." },
    ],
  },
  {
    id: "invitations",
    title: "Invitations",
    group: "Équipe",
    intro: [
      "Seul le Propriétaire invite. L’e-mail part depuis himjlean et le lien n’est jamais montré à l’agent.",
      "La personne invitée rejoint l’organisation avec l’adresse qui a reçu l’invitation. Le lien vaut sept jours.",
    ],
    tools: [
      { name: "himjlean_invite_member", role: "owner", effect: "Envoie l’invitation par e-mail, avec le rôle Admin ou Reader.", consent: true },
      { name: "himjlean_resend_invitation", role: "owner", effect: "Renvoie l’e-mail avec un nouveau lien, et désactive le précédent.", consent: true },
      { name: "himjlean_revoke_invitation", role: "owner", effect: "Révoque une invitation en attente et désactive son lien.", consent: true },
    ],
    prompts: [
      { intent: "Je veux inviter quelqu’un", prompt: "Invite paul@exemple.fr dans mon organisation himjlean, en Reader." },
      { intent: "Je veux faire le ménage", prompt: "Montre-moi les invitations himjlean en attente, et révoque celles de plus d’une semaine." },
    ],
    notes: [
      "10 membres par organisation. Les invitations encore en attente expirent dès que ce nombre est atteint.",
      "20 invitations en attente au plus, une minute entre deux envois, et 10 envois par heure.",
      "Si l’e-mail ne part pas, l’invitation reste en attente : renvoyez-la depuis les paramètres de l’organisation sur le web.",
    ],
  },
  {
    id: "roles-et-droits",
    title: "Rôles et droits",
    group: "Équipe",
    intro: [
      "Trois rôles par organisation. Le Propriétaire est unique, l’Admin gère le travail, le Reader fait avancer les tâches qui lui sont attribuées.",
      "Une action refusée renvoie toujours la même phrase : « Votre rôle ne permet pas cette action. » L’agent vous l’explique sans réessayer.",
    ],
    rights: [
      { action: "Lire les projets, les tâches et le cadrage", owner: "Oui", admin: "Oui", reader: "Oui" },
      { action: "Créer et modifier une tâche", owner: "Oui", admin: "Oui", reader: "Non" },
      { action: "Faire avancer une tâche attribuée", owner: "Oui", admin: "Oui", reader: "Ses tâches" },
      { action: "Valider en dev", owner: "Oui", admin: "Oui", reader: "Ses tâches" },
      { action: "Valider en prod", owner: "Oui", admin: "Oui", reader: "Non" },
      { action: "Abandonner ou supprimer une tâche", owner: "Oui", admin: "Oui", reader: "Non" },
      { action: "Répondre au cadrage", owner: "Oui", admin: "Suggestion", reader: "Non" },
      { action: "Appliquer une suggestion de cadrage", owner: "Oui", admin: "Non", reader: "Non" },
      { action: "Inviter, changer un rôle, retirer un membre", owner: "Oui", admin: "Non", reader: "Non" },
      { action: "Créer ou supprimer un projet", owner: "Sur le web", admin: "Non", reader: "Non" },
      { action: "Supprimer ou quitter une organisation", owner: "Sur le web", admin: "Sur le web", reader: "Sur le web" },
    ],
    notes: [
      "Tout le monde lit tout, y compris les tâches validées en prod et le travail des autres.",
      "La suppression d’un projet ou d’une organisation et le départ d’une organisation restent réservés à l’interface web, qui demande une confirmation écrite.",
    ],
  },
  {
    id: "mises-a-jour",
    title: "Mises à jour",
    group: "Référence",
    intro: [
      "Le serveur se met à jour tout seul : ses nouveaux outils apparaissent dans votre prochaine conversation.",
      "Seul le plugin, qui apporte le skill et la déclaration du serveur, se met à jour depuis votre agent.",
    ],
    updates: true,
  },
  {
    id: "depannage",
    title: "Dépannage",
    group: "Référence",
    intro: [
      "Les refus du serveur portent toujours un code et une phrase qui dit quoi faire ensuite.",
    ],
    problems: [
      { symptom: "Aucun outil himjlean dans la conversation", cause: "Le plugin vient d’être installé ou mis à jour.", fix: "Ouvrez une nouvelle conversation. Avec Claude Code, redémarrez-le." },
      { symptom: "« Session MCP expirée »", cause: "L’autorisation du serveur a pris fin.", fix: "Relancez la connexion de votre agent, puis autorisez himjlean dans le navigateur." },
      { symptom: "« Votre rôle ne permet pas cette action »", cause: "Votre rôle dans cette organisation ne couvre pas l’action demandée.", fix: "Demandez au Propriétaire de la faire, ou de changer votre rôle." },
      { symptom: "« Membre introuvable »", cause: "L’adresse donnée n’appartient à aucun membre actif.", fix: "Demandez la liste de l’équipe, puis reprenez l’adresse exacte." },
      { symptom: "« Aucun projet sélectionné »", cause: "La conversation ne sait pas sur quel projet travailler.", fix: "Nommez le projet, l’agent le mémorise pour la suite." },
      { symptom: "« Tâche verrouillée »", cause: "La tâche est validée en prod, ou validée en dev dans le cas d’une suppression.", fix: "Créez une tâche de suivi, ou repassez la tâche en cours avant de la supprimer." },
      { symptom: "« Cette tâche a changé depuis votre lecture »", cause: "Quelqu’un l’a modifiée entre la lecture et l’écriture.", fix: "Relisez la tâche, puis relancez la modification." },
      { symptom: "L’invitation n’arrive pas", cause: "L’e-mail est en attente d’envoi, ou l’adresse est erronée.", fix: "Renvoyez l’invitation depuis les paramètres de l’organisation, ou révoquez-la et invitez la bonne adresse." },
      { symptom: "« Patientez une minute entre deux invitations »", cause: "Les envois sont limités pour éviter les abus.", fix: "Attendez une minute. Au-delà de 10 envois dans l’heure, attendez l’heure suivante." },
    ],
  },
];

const groupOrder: DocGroupName[] = ["Démarrer", "Utiliser", "Équipe", "Référence"];

export const documentationGroups = groupOrder.map(label => ({
  label,
  items: documentationSections.filter(section => section.group === label),
}));
