import Image from "next/image";

/**
 * Foto de quem apresenta, vinda do próprio webinar (`presenter_avatar_url`).
 * Nenhuma imagem de cliente mora no repositório: sem URL, quem chama cai no
 * avatar de inicial (ver `HwAvatar`). O círculo é só enquadramento por CSS.
 */
export function PresenterAvatar({
  name,
  src,
  size = 40,
}: {
  name: string;
  src: string;
  size?: number;
}) {
  return (
    <span
      className="relative block shrink-0 overflow-hidden rounded-full border border-[#e5e5e5] bg-[#f2f2f2]"
      style={{ width: size, height: size }}
    >
      {/* Foto enviada pelo painel (/img/…): o Next reduz para o tamanho exibido
          e converte para WebP — uma foto de celular de vários MB virava um
          avatar de 30px repetido no chat. URL externa segue como veio. */}
      <Image
        src={src}
        alt={name}
        fill
        sizes={`${size}px`}
        className="object-cover"
        unoptimized={!src.startsWith("/")}
      />
    </span>
  );
}
