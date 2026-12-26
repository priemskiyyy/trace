import { PRODUCTS } from "example-shared/boutique/catalog/constants/products";
import type { ProductId } from "example-shared/boutique/catalog/types/ProductId";

export const getProduct = (id: ProductId) => PRODUCTS[id];
