import cameraArt from '../../assets/art/category-camera.png';
import lampArt from '../../assets/art/category-lamp.png';
import bagArt from '../../assets/art/category-bag.png';
import bookArt from '../../assets/art/category-book.png';
import digitalArt from '../../assets/art/category-digital.png';
import clothingArt from '../../assets/art/category-clothing.png';
import furnitureArt from '../../assets/art/category-furniture.png';
import otherArt from '../../assets/art/category-other.png';
import type { SecondhandCategory } from '../../utils/xiaoshoujiSecondhandCategories';

export const SECONDHAND_CATEGORY_ART: Record<SecondhandCategory, string> = {
    camera: cameraArt,
    lamp: lampArt,
    bag: bagArt,
    book: bookArt,
    digital: digitalArt,
    clothing: clothingArt,
    furniture: furnitureArt,
    other: otherArt,
};
