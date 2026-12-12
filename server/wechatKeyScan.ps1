<#
  Extracts WeChat 4.x database keys from the running Weixin process memory, using each
  database file's own salt as known plaintext — no prior key knowledge required.

  WCDB caches each key in memory as the ASCII string  x'<64-hex-key><32-hex-salt>'  and,
  since v4.1.13, XORs that string with a 32-byte repeating pad. Because every database
  file begins with its 16-byte salt, the 32 ASCII hex chars of the salt are known; from
  the salt region we recover the pad, deobfuscate the preceding key hex, and validate the
  x'...' hex pattern. Everything runs locally; nothing is sent anywhere.

  Usage:  powershell -NoProfile -ExecutionPolicy Bypass -File wechatKeyScan.ps1 -DbStorage <path>
  Output (stdout): a JSON object { "<saltHex>": "<keyHex>", ... }  or  { "error": "<code>" }
#>
param([Parameter(Mandatory=$true)][string]$DbStorage)
$ErrorActionPreference = "Stop"

function Fail($code){ Write-Output "{""error"":""$code""}"; exit 0 }
if(-not (Test-Path $DbStorage)){ Fail "db_storage_not_found" }

# --- collect each database file's salt (first 16 bytes -> 32 ASCII hex chars) ---
$saltHexes = New-Object System.Collections.Generic.HashSet[string]
Get-ChildItem -Path $DbStorage -Recurse -Filter *.db -File -ErrorAction SilentlyContinue | ForEach-Object {
  try {
    $fs = [System.IO.File]::Open($_.FullName, 'Open', 'Read', 'ReadWrite, Delete')
    try { $b = New-Object byte[] 16; if($fs.Read($b,0,16) -eq 16){ [void]$saltHexes.Add((($b | ForEach-Object { $_.ToString('x2') }) -join '')) } }
    finally { $fs.Close() }
  } catch {}
}
if($saltHexes.Count -eq 0){ Fail "no_databases" }

# Largest process first: WCDB caches every key in one process (usually the biggest), so we
# scan in descending memory order and stop at the first process that yields keys.
$procList = @(Get-Process Weixin -ErrorAction SilentlyContinue | Sort-Object WorkingSet64 -Descending)
if($procList.Count -eq 0){ Fail "weixin_not_running" }

$cs = @"
using System; using System.Collections.Generic; using System.Runtime.InteropServices;
public class KeyScan {
  [DllImport("kernel32.dll")] public static extern IntPtr OpenProcess(uint a, bool b, int pid);
  [DllImport("kernel32.dll")] public static extern bool CloseHandle(IntPtr h);
  [DllImport("kernel32.dll")] public static extern bool ReadProcessMemory(IntPtr h, IntPtr addr, byte[] buf, int size, out IntPtr read);
  [StructLayout(LayoutKind.Sequential)] public struct MBI { public IntPtr Base; public IntPtr Alloc; public uint AllocProt; public IntPtr Size; public uint State; public uint Protect; public uint Type; }
  [DllImport("kernel32.dll")] public static extern IntPtr VirtualQueryEx(IntPtr h, IntPtr addr, out MBI mbi, uint len);
  public static IntPtr Open(int pid){ return OpenProcess(0x0010|0x0400, false, pid); }
  // Only committed, private (heap) PAGE_READWRITE regions: that is where WCDB caches the key
  // strings, and it skips the large mapped/image/paged-out memory that makes scanning slow.
  public static List<long[]> Regions(IntPtr h){ var list=new List<long[]>(); long addr=0; MBI m; int sz=Marshal.SizeOf(typeof(MBI));
    while(VirtualQueryEx(h,(IntPtr)addr,out m,(uint)sz)!=IntPtr.Zero){ long b=(long)m.Base; long s=(long)m.Size; if(s<=0){addr=b+0x1000;continue;}
      bool commit=m.State==0x1000; bool rw=(m.Protect&0xFF)==0x04; bool priv=m.Type==0x20000;
      if(commit&&rw&&priv) list.Add(new long[]{b,s}); addr=b+s; } return list; }
  public static byte[] Read(IntPtr h, long addr, int len){ byte[] buf; try{ buf=new byte[len]; }catch{ return null; } IntPtr got;
    if(ReadProcessMemory(h,(IntPtr)addr,buf,len,out got)&&(long)got==len) return buf; return null; }
  static bool IsHex(byte c){ return (c>=48&&c<=57)||(c>=97&&c<=102); }

  // salts: array of 32-byte ASCII salt-hex; byFirst: first-byte -> indices. Returns "saltHex:keyHex" list.
  public static List<string> Scan(byte[] b, byte[][] salts, List<int>[] byFirst, bool[] found, string[] saltHex){
    var outp=new List<string>(); int last=b.Length-33;
    for(int p=66;p<=last;p++){
      byte need=(byte)(b[p]^b[p+32]^0x27);
      var idxs=byFirst[need]; if(idxs==null) continue;
      foreach(int idx in idxs){
        if(found[idx]) continue;
        var saltA=salts[idx];
        var pad=new byte[32]; for(int k=0;k<32;k++) pad[k]=(byte)(b[p+k]^saltA[k]);
        int qx=p-66, qq=p-65;
        if((byte)(b[qx]^pad[((qx-p)%32+32)%32])!=0x78) continue;
        if((byte)(b[qq]^pad[((qq-p)%32+32)%32])!=0x27) continue;
        var kh=new char[64]; bool ok=true;
        for(int j=0;j<64;j++){ int q=p-64+j; byte c=(byte)(b[q]^pad[((q-p)%32+32)%32]); if(!IsHex(c)){ ok=false; break; } kh[j]=(char)c; }
        if(!ok) continue;
        found[idx]=true;
        outp.Add(saltHex[idx]+":"+new string(kh));
      }
    }
    return outp;
  }
}
"@
Add-Type -TypeDefinition $cs

# build salt arrays + first-byte index
$saltArr = @($saltHexes)
$n = $saltArr.Count
$salts = New-Object 'byte[][]' $n
$saltHexStr = New-Object 'string[]' $n
$byFirst = New-Object 'System.Collections.Generic.List[int][]' 256
for($i=0;$i -lt $n;$i++){
  $salts[$i] = [System.Text.Encoding]::ASCII.GetBytes($saltArr[$i])
  $saltHexStr[$i] = $saltArr[$i]
  $fb = $salts[$i][0]
  if($byFirst[$fb] -eq $null){ $byFirst[$fb] = New-Object System.Collections.Generic.List[int] }
  $byFirst[$fb].Add($i)
}
$found = New-Object 'bool[]' $n
$result = @{}

foreach($pr in $procList){
  $h=[KeyScan]::Open($pr.Id); if($h -eq [IntPtr]::Zero){ continue }
  try{
    foreach($rg in [KeyScan]::Regions($h)){
      if($rg[1] -gt 16MB){ continue }
      $buf=[KeyScan]::Read($h,$rg[0],[int]$rg[1]); if($buf -eq $null){ continue }
      foreach($hit in [KeyScan]::Scan($buf,$salts,$byFirst,$found,$saltHexStr)){
        $parts=$hit.Split(':'); $result[$parts[0]]=$parts[1]
      }
    }
  } finally { [KeyScan]::CloseHandle($h)|Out-Null }
  if($result.Count -gt 0){ break }  # keys all live in one process; stop once we've found it
}

# emit JSON
$sb = New-Object System.Text.StringBuilder
[void]$sb.Append('{')
$first=$true
foreach($k in $result.Keys){ if(-not $first){ [void]$sb.Append(',') }; [void]$sb.Append('"'+$k+'":"'+$result[$k]+'"'); $first=$false }
[void]$sb.Append('}')
Write-Output $sb.ToString()
