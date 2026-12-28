import Image from "next/image";
import type { ReactNode } from "react";
import styles from "./ChristmasCapture.module.css";

export function ChristmasCapture({ signup, language, slug }: { signup: ReactNode; language: string; slug: string }) {
  const protocolo = slug === "classe-protocolo-sesiones";
  const pt = /^pt(?:-|$)/i.test(language);
  const fimDeAno = slug === "especial-natal-s";
  return (
    <div lang={pt ? "pt-BR" : "es"} className={protocolo ? `${styles.page} ${styles.protocol}` : fimDeAno ? `${styles.page} ${styles.fimDeAno}` : styles.page}>
      <article className={styles.card}>
        <header className={styles.hero}>
          <p className={styles.kicker}>{pt ? "Aula online gratuita" : "Clase online gratuita"}</p>
          <h1>{protocolo ? "Clase especial " : pt ? "Aula especial de " : "Clase especial de "}<em>{protocolo ? "Protocolo Completo" : fimDeAno ? "Fim de Ano" : pt ? "Natal" : "Navidad"}</em></h1>
          <figure className={styles.portrait}>
            <Image
              src={protocolo ? "/img-captura/protocolo-guilherme.webp" : fimDeAno ? "/img-captura/guilherme-fim-de-ano.jpeg" : "/img-captura/navidad-guilherme.webp"}
              alt={protocolo || fimDeAno ? "Guilherme Moscat" : pt ? "Guilherme Moscat com gorro de Natal" : "Guilherme Moscat con gorro de Navidad"}
              width={445}
              height={303}
              unoptimized
              preload
            />
            <figcaption>Guilherme Moscat</figcaption>
          </figure>
          <p className={styles.intro}>{pt ? "Eu te convido para minha aula especial de fim de ano sobre desbloqueio metabólico." : "Te invito a mi clase especial, donde te enseñaré el Protocolo Natural para el Desbloqueo Metabólico."}</p>
        </header>
        <section className={styles.registration} aria-labelledby="navidad-reserva">
          <h2 id="navidad-reserva">{pt ? "Quero participar desta sessão" : "Quiero participar en esta sesión"}</h2>
          {signup}
        </section>
      </article>
    </div>
  );
}
