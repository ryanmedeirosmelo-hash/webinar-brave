import Image from "next/image";
import type { ReactNode } from "react";
import styles from "./ChristmasCapture.module.css";

export function ChristmasCapture({ signup }: { signup: ReactNode }) {
  return (
    <div lang="es" className={styles.page}>
      <article className={styles.card}>
        <header className={styles.hero}>
          <p className={styles.kicker}>Clase online gratuita</p>
          <h1>Clase especial de <em>Navidad</em></h1>
          <figure className={styles.portrait}>
            <Image
              src="/img-captura/navidad-guilherme.webp"
              alt="Guilherme Moscat con gorro de Navidad"
              width={445}
              height={303}
              unoptimized
              preload
            />
            <figcaption>Guilherme Moscat</figcaption>
          </figure>
          <p className={styles.intro}>Te invito a mi clase especial, donde te enseñaré el Protocolo Natural para el Desbloqueo Metabólico.</p>
        </header>
        <section className={styles.registration} aria-labelledby="navidad-reserva">
          <h2 id="navidad-reserva">Quiero participar en esta sesión</h2>
          {signup}
        </section>
      </article>
    </div>
  );
}
