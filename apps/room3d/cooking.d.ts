export interface DishSelection {
  ingredients: string[];
  seasonings: string[];
}

export interface Dish extends DishSelection {
  name: string;
  description: string;
  feedback: string;
}

export const INGREDIENTS: ReadonlyArray<readonly [string, string]>;
export const SEASONINGS: ReadonlyArray<readonly [string, string]>;
export function makeDish(ingredients: string[], seasonings: string[]): Dish;
export function cookingPanel(selection: DishSelection, stage?: 'select' | 'cooking' | 'cooked' | 'plated' | 'served'): string;
