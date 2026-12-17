/**
 * The exported Pack 2 shop (step 31, decisions `pack2-export-backend`, `pack2-export-admin`): its
 * build sets `VITE_SINGLE_SITE=true` (`frontend/.env` of the export). Only the shop's « Gérer »
 * space is used there, with its own login form and no link back to the builder.
 */
export const SINGLE_SITE = import.meta.env.VITE_SINGLE_SITE === 'true';
