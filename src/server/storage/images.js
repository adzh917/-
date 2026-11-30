const fs = require('fs');
const path = require('path');
const { randomUUID } = require('crypto');
const { DEFAULT_DATA_GROUP_ID, getDataGroup, getUploadDirForDataGroup, getUploadPublicPath } = require('./dataGroups');

const MAX_IMAGE_SIZE = 5 * 1024 * 1024;

function imageError(message, status = 400) {
  const error = new Error(message);
  error.status = status;
  return error;
}

function imageExtension(buffer) {
  if (buffer.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'))) return '.png';
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return '.jpg';
  if (['GIF87a', 'GIF89a'].includes(buffer.toString('ascii', 0, 6))) return '.gif';
  if (buffer.length >= 12 && buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP') return '.webp';
  if (buffer.length >= 16 && buffer.toString('ascii', 4, 8) === 'ftyp') {
    const boxSize = buffer.readUInt32BE(0);
    if (boxSize >= 16 && boxSize <= buffer.length) {
      const brands = [buffer.toString('ascii', 8, 12)];
      for (let offset = 16; offset + 4 <= boxSize; offset += 4) brands.push(buffer.toString('ascii', offset, offset + 4));
      if (brands.some((brand) => brand === 'avif' || brand === 'avis')) return '.avif';
    }
  }
  throw imageError('无法识别图片，请选择 PNG、JPG、WebP、GIF 或 AVIF 文件');
}

function uploadDirectory(dataGroupId) {
  if (getDataGroup(dataGroupId).id !== dataGroupId) throw imageError('数据组不存在，请重新选择', 404);
  return getUploadDirForDataGroup(dataGroupId);
}

function saveUploadedImage(buffer, dataGroupId) {
  if (!Buffer.isBuffer(buffer) || !buffer.length) throw imageError('没有上传图片内容');
  if (buffer.length > MAX_IMAGE_SIZE) throw imageError('图片不能超过 5 MB');
  const extension = imageExtension(buffer);
  const directory = uploadDirectory(dataGroupId);
  fs.mkdirSync(directory, { recursive: true });
  const filename = `${randomUUID()}${extension}`;
  fs.writeFileSync(path.join(directory, filename), buffer, { flag: 'wx' });
  return getUploadPublicPath(dataGroupId, filename);
}

function imagePath(value, dataGroupId) {
  if (value === '' || value === null || value === undefined) return '';
  if (typeof value !== 'string' || !value.startsWith('/uploads/')) throw imageError('图片引用无效，请重新上传');
  let decoded;
  try { decoded = decodeURIComponent(value.split(/[?#]/)[0]); } catch { throw imageError('图片引用无效，请重新上传'); }
  const match = decoded.match(/^\/uploads\/(?:((?:data)[A-Za-z0-9_.-]*)\/)?([A-Za-z0-9_.-]+)$/);
  if (!match || /^\.{1,2}$/.test(match[2])) throw imageError('图片引用无效，请重新上传');
  const sourceGroupId = match[1] || DEFAULT_DATA_GROUP_ID;
  const sourceDirectory = uploadDirectory(sourceGroupId);
  const filename = match[2];
  const sourcePath = path.join(sourceDirectory, filename);
  if (!fs.existsSync(sourcePath) || !fs.statSync(sourcePath).isFile()) throw imageError('图片文件已丢失，请重新上传');
  const relative = path.relative(fs.realpathSync(sourceDirectory), fs.realpathSync(sourcePath));
  if (!relative || relative.startsWith('..') || path.isAbsolute(relative)) throw imageError('图片引用无效，请重新上传');
  if (fs.statSync(sourcePath).size > MAX_IMAGE_SIZE) throw imageError('图片不能超过 5 MB');
  const buffer = fs.readFileSync(sourcePath);
  const extension = imageExtension(buffer);
  const originalExtension = path.extname(filename).toLowerCase();
  if (sourceGroupId === dataGroupId && (originalExtension === extension || (extension === '.jpg' && originalExtension === '.jpeg'))) {
    return getUploadPublicPath(dataGroupId, filename);
  }
  return saveUploadedImage(buffer, dataGroupId);
}

module.exports = { MAX_IMAGE_SIZE, saveUploadedImage, imagePath };
