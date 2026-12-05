use anyhow::{Context, Result, bail};
use serde_json::{Map, Value, json};
use std::io::Read;

struct Field {
    name: String,
    kind: i64,
    array: bool,
    id: u64,
}

struct Definition {
    name: String,
    kind: u8,
    fields: Vec<Field>,
}

struct Reader<'a> {
    bytes: &'a [u8],
    at: usize,
}

impl Reader<'_> {
    fn byte(&mut self) -> Result<u8> {
        let byte = *self
            .bytes
            .get(self.at)
            .context("Unexpected end of Figma data")?;
        self.at += 1;
        Ok(byte)
    }

    fn uint(&mut self) -> Result<u64> {
        let mut value = 0u64;
        let mut shift = 0;
        loop {
            let byte = self.byte()?;
            if shift < 64 {
                value |= u64::from(byte & 127) << shift;
            }
            shift += 7;
            if byte & 128 == 0 {
                return Ok(value);
            }
        }
    }

    fn int(&mut self) -> Result<i64> {
        let value = self.uint()?;
        Ok((value >> 1) as i64 ^ -((value & 1) as i64))
    }

    fn float(&mut self) -> Result<f64> {
        let first = self.byte()?;
        if first == 0 {
            return Ok(0.0);
        }
        let rest = self
            .bytes
            .get(self.at..self.at + 3)
            .context("Unexpected end of Figma data")?;
        self.at += 3;
        let bits = u32::from(first)
            | u32::from(rest[0]) << 8
            | u32::from(rest[1]) << 16
            | u32::from(rest[2]) << 24;
        Ok(f64::from(f32::from_bits(bits.rotate_left(23))))
    }

    fn string(&mut self) -> Result<String> {
        let end = self.bytes[self.at..]
            .iter()
            .position(|byte| *byte == 0)
            .context("Unterminated string in Figma data")?;
        let value = String::from_utf8_lossy(&self.bytes[self.at..self.at + end]).into_owned();
        self.at += end + 1;
        Ok(value)
    }
}

fn inflate(bytes: &[u8]) -> Result<Vec<u8>> {
    let mut out = Vec::new();
    if bytes.starts_with(&[0x28, 0xb5, 0x2f, 0xfd]) {
        ruzstd::decoding::StreamingDecoder::new(bytes)
            .map_err(|error| anyhow::anyhow!("{error}"))?
            .read_to_end(&mut out)?;
    } else {
        flate2::read::DeflateDecoder::new(bytes).read_to_end(&mut out)?;
    }
    Ok(out)
}

fn schema(bytes: &[u8]) -> Result<Vec<Definition>> {
    let mut reader = Reader { bytes, at: 0 };
    let count = reader.uint()?;
    let mut definitions = Vec::new();
    for _ in 0..count {
        let name = reader.string()?;
        let kind = reader.byte()?;
        let field_count = reader.uint()?;
        let mut fields = Vec::new();
        for _ in 0..field_count {
            fields.push(Field {
                name: reader.string()?,
                kind: reader.int()?,
                array: reader.byte()? != 0,
                id: reader.uint()?,
            });
        }
        definitions.push(Definition { name, kind, fields });
    }
    Ok(definitions)
}

fn value(
    reader: &mut Reader,
    definitions: &[Definition],
    kind: i64,
    blobs: &mut Vec<Vec<u8>>,
) -> Result<Value> {
    match kind {
        -1 => return Ok(json!(reader.byte()? != 0)),
        -2 => return Ok(json!(reader.byte()?)),
        -3 | -7 => return Ok(json!(reader.int()?)),
        -4 | -8 => return Ok(json!(reader.uint()?)),
        -5 => return Ok(json!(reader.float()?)),
        -6 => return Ok(json!(reader.string()?)),
        _ => {}
    }
    let definition = usize::try_from(kind)
        .ok()
        .and_then(|index| definitions.get(index))
        .context("Unknown type in Figma schema")?;
    match definition.kind {
        0 => {
            let raw = reader.uint()?;
            Ok(definition
                .fields
                .iter()
                .find(|field| field.id == raw)
                .map_or(json!(raw), |field| json!(field.name)))
        }
        1 => {
            let mut map = Map::new();
            for field in &definition.fields {
                map.insert(
                    field.name.clone(),
                    field_value(reader, definitions, field, blobs)?,
                );
            }
            Ok(Value::Object(map))
        }
        2 => {
            let mut map = Map::new();
            loop {
                let id = reader.uint()?;
                if id == 0 {
                    return Ok(Value::Object(map));
                }
                let field = definition
                    .fields
                    .iter()
                    .find(|field| field.id == id)
                    .with_context(|| format!("Unknown field {id} in {}", definition.name))?;
                map.insert(
                    field.name.clone(),
                    field_value(reader, definitions, field, blobs)?,
                );
            }
        }
        other => bail!("Unknown definition kind {other}"),
    }
}

fn field_value(
    reader: &mut Reader,
    definitions: &[Definition],
    field: &Field,
    blobs: &mut Vec<Vec<u8>>,
) -> Result<Value> {
    if !field.array {
        return value(reader, definitions, field.kind, blobs);
    }
    let count = reader.uint()? as usize;
    if field.kind == -2 {
        let bytes = reader
            .bytes
            .get(reader.at..reader.at + count)
            .context("Unexpected end of Figma data")?;
        reader.at += count;
        blobs.push(bytes.to_vec());
        return Ok(json!(blobs.len() - 1));
    }
    let mut items = Vec::with_capacity(count.min(1 << 16));
    for _ in 0..count {
        items.push(value(reader, definitions, field.kind, blobs)?);
    }
    Ok(Value::Array(items))
}

pub struct Message {
    pub root: Value,
    pub bytes: Vec<Vec<u8>>,
}

pub fn decode(data: &[u8]) -> Result<Message> {
    if !data.starts_with(b"fig-kiwi") {
        bail!("This is not a Figma file");
    }
    let mut chunks = Vec::new();
    let mut at = 12;
    while at + 4 <= data.len() {
        let size = u32::from_le_bytes(data[at..at + 4].try_into()?) as usize;
        at += 4;
        chunks.push(data.get(at..at + size).context("Truncated Figma file")?);
        at += size;
    }
    let [schema_chunk, message_chunk, ..] = chunks.as_slice() else {
        bail!("The Figma file has no design data");
    };
    let definitions = schema(&inflate(schema_chunk)?)?;
    let root = definitions
        .iter()
        .position(|definition| definition.name == "Message")
        .context("No Message type in Figma schema")?;
    let bytes = inflate(message_chunk)?;
    let mut blobs = Vec::new();
    let root = value(
        &mut Reader {
            bytes: &bytes,
            at: 0,
        },
        &definitions,
        root as i64,
        &mut blobs,
    )?;
    Ok(Message { root, bytes: blobs })
}
