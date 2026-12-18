// PMTiles v3 directories and protobuf fields both use unsigned base-128 varints.
export class Cursor {
  pos = 0
  /** @param {Uint8Array} bytes */
  constructor(bytes) { this.bytes = bytes }
  get done() { return this.pos === this.bytes.length }
  number() {
    let value=0, scale=1
    while (this.pos < this.bytes.length && scale <= 2**49) {
      const byte = this.bytes[this.pos++]
      value += (byte & 127)*scale
      if (byte < 128) return value
      scale *= 128
    }
    throw Error('Invalid varint')
  }
  block() {
    const length=this.number(), start=this.pos
    this.pos += length
    if (this.pos > this.bytes.length) throw Error('Truncated data')
    return this.bytes.subarray(start,this.pos)
  }
  /** @param {number} wire */
  skip(wire) {
    if (wire===0) this.number()
    else if (wire===1) this.pos+=8
    else if (wire===2) { const n = this.number(); this.pos+=n }
    else if (wire===5) this.pos+=4
    else throw Error('Unknown wire type')
  }
}
