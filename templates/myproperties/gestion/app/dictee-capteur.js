// Le micro de la dictée (app/dictee.js), dans le fil audio du navigateur : le son du micro, au taux de la carte son,
// ramené à 16 kHz (moyenne des échantillons de chaque intervalle), en PCM 16 bits, par paquets de 100 ms.
class CapteurDictee extends AudioWorkletProcessor {
  constructor(options) {
    super();
    this.taux = (options && options.processorOptions && options.processorOptions.taux) || 16000;
    this.pas = sampleRate / this.taux;
    this.paquet = new Int16Array(this.taux / 10);
    this.n = 0;
    this.somme = 0;
    this.compte = 0;
    this.reste = 0;
  }
  process(entrees) {
    const canal = entrees[0] && entrees[0][0];
    if (!canal) return true;
    for (let i = 0; i < canal.length; i++) {
      this.somme += canal[i];
      this.compte++;
      this.reste += 1;
      if (this.reste >= this.pas) {
        this.reste -= this.pas;
        const v = Math.max(-1, Math.min(1, this.somme / this.compte));
        this.paquet[this.n++] = v < 0 ? v * 0x8000 : v * 0x7fff;
        this.somme = 0;
        this.compte = 0;
        if (this.n === this.paquet.length) {
          this.port.postMessage(this.paquet.buffer, [this.paquet.buffer]);
          this.paquet = new Int16Array(this.taux / 10);
          this.n = 0;
        }
      }
    }
    return true;
  }
}
registerProcessor("dictee-capteur", CapteurDictee);
