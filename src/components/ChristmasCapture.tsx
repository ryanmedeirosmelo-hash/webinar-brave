import Image from "next/image";
import type { ReactNode } from "react";
import styles from "./ChristmasCapture.module.css";

export function ChristmasCapture({ signup }: { signup: ReactNode }) {
  return (
    <div lang="es" className={styles.page}>
      <article className={styles.card}>
        <header className={styles.hero}>
          <p className={styles.kicker}>Clase online gratuita</p>
          <h1>Especial de <em>Navidad</em></h1>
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
          <p className={styles.intro}>Conoce el Protocolo Natural para el Desbloqueo Metabólico en esta clase con Guilherme Moscat.</p>
        </header>
        <section className={styles.registration} aria-labelledby="navidad-reserva">
          <h2 id="navidad-reserva">Reserva tu lugar</h2>
          <p>Completa el registro para recibir el acceso a tu sesión.</p>
          {signup}
        </section>
      </article>
    </div>
  );
}
