import BinIcon from "./BinIcon";
import { BINS, CATS, ORDER } from "../lib/categories";

// `activeBin` lights up the bin that matches the current result.
export default function BinGuide({ activeBin }) {
  return (
    <section className="band guide" id="tempat">
      <div className="in">
        <h2>Delapan material, lima tempat buang</h2>
        <p className="lede">
          Warna mengikuti kebiasaan tempat sampah di Indonesia. Tempat yang sesuai dengan hasil fotomu akan menyala.
        </p>
        <div className="bins">
          {Object.entries(BINS).map(([key, bin]) => {
            const items = ORDER.filter((c) => CATS[c].bin === key);
            return (
              <div key={key} className={`bincard ${activeBin === key ? "on" : ""}`} style={{ "--c": bin.color }}>
                <BinIcon color={bin.color} open={activeBin === key} />
                <h3>{bin.name}</h3>
                <ul>
                  {items.map((c) => (
                    <li key={c}>{CATS[c].id}</li>
                  ))}
                </ul>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
