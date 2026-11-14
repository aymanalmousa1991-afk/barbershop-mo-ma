import { Scissors, Sparkles, User, Gift, type LucideIcon } from 'lucide-react';

// Categorieën van diensten, in de volgorde waarin ze getoond worden.
// De sleutels moeten gelijk zijn aan SERVICE_CATEGORIES in server/adminRoutes.cjs.
export interface ServiceCategory {
  key: string;
  title: string;
  headerClass: string; // achtergrond van de kop op de tarievenpagina
  iconClass: string;
  icon: LucideIcon;
}

export const SERVICE_CATEGORIES: ServiceCategory[] = [
  { key: 'heren', title: 'Heren', headerClass: 'bg-[#6b0f1a]', iconClass: 'text-[#6b0f1a]', icon: Scissors },
  { key: 'baard', title: 'Baardverzorging', headerClass: 'bg-[#1a1a1a]', iconClass: 'text-[#1a1a1a]', icon: Sparkles },
  { key: 'jong', title: 'Jonge Heren', headerClass: 'bg-[#1a1a1a]', iconClass: 'text-[#1a1a1a]', icon: User },
  { key: 'overige', title: 'Overige services', headerClass: 'bg-stone-700', iconClass: 'text-stone-700', icon: Gift },
];

const FALLBACK = 'overige';

export function categoryTitle(key?: string): string {
  return (SERVICE_CATEGORIES.find(c => c.key === key) || SERVICE_CATEGORIES.find(c => c.key === FALLBACK)!).title;
}

// Groepeer diensten per categorie (onbekende categorie → Overige), gesorteerd op volgorde en naam.
// Lege categorieën worden weggelaten.
export function groupByCategory<T extends { category?: string; sort_order?: number; name: string }>(services: T[]) {
  const known = new Set(SERVICE_CATEGORIES.map(c => c.key));
  return SERVICE_CATEGORIES
    .map(category => ({
      category,
      services: services
        .filter(s => (known.has(s.category || '') ? s.category : FALLBACK) === category.key)
        .sort((a, b) => (a.sort_order ?? 100) - (b.sort_order ?? 100) || a.name.localeCompare(b.name, 'nl')),
    }))
    .filter(g => g.services.length > 0);
}
