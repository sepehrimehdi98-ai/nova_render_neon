"""Install the pinned Apache-2.0 Vosk Persian model for the standalone browser client."""
import gzip, hashlib, io, os, shutil, sys, tarfile, tempfile, urllib.request, zipfile
from pathlib import Path, PurePosixPath
URL="https://alphacephei.com/vosk/models/vosk-model-small-fa-0.42.zip"
SHA256="977cb5faa538f3a835ccfd35f5f6d8284b5c450b89c700b9bd4736b66536ad46"
ROOT="vosk-model-small-fa-0.42"
MAX_ZIP=80_000_000
MAX_EXPANDED=180_000_000
def build(destination):
    destination=Path(destination)
    destination.parent.mkdir(parents=True,exist_ok=True)
    with tempfile.TemporaryDirectory() as work:
        source=Path(work)/"model.zip"
        h=hashlib.sha256();size=0
        with urllib.request.urlopen(URL,timeout=90) as response,source.open("wb") as out:
            while True:
                chunk=response.read(1024*1024)
                if not chunk:break
                size+=len(chunk)
                if size>MAX_ZIP:raise ValueError("Persian model archive exceeds safety limit")
                h.update(chunk);out.write(chunk)
        if h.hexdigest()!=SHA256:raise ValueError("Persian speech model checksum mismatch")
        with zipfile.ZipFile(source) as z:
            infos=z.infolist()
            if sum(x.file_size for x in infos)>MAX_EXPANDED:raise ValueError("Oversized Persian model")
            names=set();seen=set()
            for item in infos:
                p=PurePosixPath(item.filename)
                if p.is_absolute() or '..' in p.parts or not p.parts or p.parts[0]!=ROOT or item.filename in seen or ((item.external_attr>>16)&0o170000)==0o120000:
                    raise ValueError("Unsafe model archive")
                seen.add(item.filename)
                if not item.is_dir():names.add(str(p))
            required={ROOT+'/am/final.mdl',ROOT+'/conf/model.conf',ROOT+'/graph/HCLr.fst',ROOT+'/graph/Gr.fst'}
            if not required<=names:raise ValueError("Incomplete Persian model")
            fd,temp=tempfile.mkstemp(prefix=".persian-model-",suffix=".tar.gz",dir=destination.parent);os.close(fd)
            try:
                with open(temp,"wb") as raw,gzip.GzipFile(filename="",mode="wb",fileobj=raw,mtime=0) as compressed,tarfile.open(fileobj=compressed,mode="w",format=tarfile.PAX_FORMAT) as tar:
                    for item in sorted(infos,key=lambda i:i.filename):
                        info=tarfile.TarInfo(item.filename.rstrip('/'));info.mode=0o755 if item.is_dir() else 0o644;info.uid=info.gid=info.mtime=0
                        if item.is_dir():info.type=tarfile.DIRTYPE;tar.addfile(info)
                        else:
                            info.size=item.file_size
                            with z.open(item) as f:tar.addfile(info,f)
                os.chmod(temp,0o644)
                os.replace(temp,destination)
            finally:
                if os.path.exists(temp):os.unlink(temp)
    print("Verified Persian Vosk 0.42 archive installed: "+str(destination.stat().st_size)+" bytes")
if __name__=="__main__":
    if len(sys.argv)!=2:raise SystemExit("Pass output path")
    build(sys.argv[1])
