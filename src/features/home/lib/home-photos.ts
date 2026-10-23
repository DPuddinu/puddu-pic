import type { SelectionColorName } from '@/features/gallery/lib/selection-colors';

export interface HomePhoto {
  readonly id: string;
  readonly src: string;
  readonly alt: string;
  readonly filename: string;
  readonly frame: number;
  readonly rating: number;
  readonly color?: SelectionColorName;
}

function unsplash(id: string) {
  return `https://images.unsplash.com/photo-${id}?auto=format&fit=crop&w=1600&q=80`;
}

export const HOME_ROLL: readonly HomePhoto[] = [
  {
    id: 'walk',
    src: unsplash('1606216794074-735e91aa2c92'),
    alt: 'Bride and groom walking hand in hand under a palm tree at dusk',
    filename: 'DSC_0412.jpg',
    frame: 12,
    rating: 5,
    color: 'red',
  },
  {
    id: 'bouquet',
    src: unsplash('1519741497674-611481863552'),
    alt: 'Couple holding a bouquet of roses in warm backlight',
    filename: 'DSC_0377.jpg',
    frame: 13,
    rating: 4,
  },
  {
    id: 'hands',
    src: unsplash('1465495976277-4387d4b0b4c6'),
    alt: 'Close-up of the couple’s hands showing their wedding rings',
    filename: 'DSC_0359.jpg',
    frame: 14,
    rating: 4,
    color: 'yellow',
  },
  {
    id: 'petals',
    src: unsplash('1583939003579-730e3918a45a'),
    alt: 'Guests throwing petals as the couple kisses',
    filename: 'DSC_0521.jpg',
    frame: 15,
    rating: 5,
    color: 'red',
  },
  {
    id: 'balloons',
    src: unsplash('1511285560929-80b456fea0bc'),
    alt: 'Couple releasing white balloons beside a pool full of guests',
    filename: 'DSC_0588.jpg',
    frame: 16,
    rating: 3,
  },
  {
    id: 'rings',
    src: unsplash('1515934751635-c81c6bc9a2d8'),
    alt: 'Two gold rings resting on pink roses',
    filename: 'DSC_0102.jpg',
    frame: 17,
    rating: 4,
    color: 'green',
  },
  {
    id: 'shadows',
    src: unsplash('1520854221256-17451cc331bf'),
    alt: 'Couple holding hands, their shadows stretched across the grass',
    filename: 'DSC_0449.jpg',
    frame: 18,
    rating: 5,
    color: 'yellow',
  },
  {
    id: 'arch',
    src: unsplash('1529636798458-92182e662485'),
    alt: 'Wooden ceremony arch with draped linen and a bouquet',
    filename: 'DSC_0067.jpg',
    frame: 19,
    rating: 2,
  },
  {
    id: 'gazebo',
    src: unsplash('1523438885200-e635ba2c371e'),
    alt: 'Garden gazebo set for the ceremony with white chairs and a pink aisle',
    filename: 'DSC_0031.jpg',
    frame: 20,
    rating: 3,
    color: 'blue',
  },
  {
    id: 'chairs',
    src: unsplash('1522673607200-164d1b6ce486'),
    alt: 'Two decorated chairs on a lawn facing a lake',
    filename: 'DSC_0044.jpg',
    frame: 21,
    rating: 3,
  },
  {
    id: 'tables',
    src: unsplash('1464366400600-7168b8af9bc3'),
    alt: 'Reception tables laid with blue gingham and yellow flowers',
    filename: 'DSC_0613.jpg',
    frame: 22,
    rating: 2,
    color: 'blue',
  },
  {
    id: 'confetti',
    src: unsplash('1492684223066-81342ee5ff30'),
    alt: 'Confetti falling over a dancing crowd',
    filename: 'DSC_0790.jpg',
    frame: 23,
    rating: 3,
    color: 'orange',
  },
];

export const HOME_FEATURE_PHOTO = HOME_ROLL[0];
