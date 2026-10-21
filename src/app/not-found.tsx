import Image from 'next/image';

export default function NotFound() {
  return (
    <div className="flex flex-col items-center justify-center min-h-[70vh] p-8 text-center">
      <div className="relative size-[70vh] pt-8 px-2 mb-2">
        <Image
          src="/pepe-404-polygonal.png"
          alt="Pepe the cat looking lost"
          fill
          sizes="70vh"
          className="object-cover grayscale"
          priority
        />
      </div>
      <p className="text-muted-foreground mb-2 max-w-md">
        Pepe ha cercato ovunque, ma questa pagina sembra non esistere.
      </p>
      <p className="text-muted-foreground mb-8 max-w-md">
        Chiedi a Dario di mandarti il link giusto{' '}
      </p>
    </div>
  );
}
