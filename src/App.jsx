
import { useState, useEffect, useRef } from 'react'
import { supabase, adminAuthClient, toInternalEmail } from './supabaseClient'
import html2pdf from 'html2pdf.js'
import { Capacitor } from '@capacitor/core'
import { Filesystem, Directory } from '@capacitor/filesystem'
import { Share } from '@capacitor/share'

export default function App() {
  const [session, setSession] = useState(null)
  const [me, setMe] = useState(null)
  const [allStaff, setAllStaff] = useState([])
  const [divisions, setDivisions] = useState([])
  const [wires, setWires] = useState([])
  const [subIds, setSubIds] = useState([])
  const [watermark, setWatermark] = useState('NEHRI TAAR CERTIFIED')
  const [tab, setTab] = useState('inbox') // inbox | compose | oversight | admin | password

  // Login states
  const [loginId, setLoginId] = useState('')
  const [password, setPassword] = useState('')
  const [authError, setAuthError] = useState('')
  const [loading, setLoading] = useState(false)

  // Compose states
  const [toSearch, setToSearch] = useState('')
  const [selectedTo, setSelectedTo] = useState([])
  const [copySearch, setCopySearch] = useState('')
  const [selectedCopy, setSelectedCopy] = useState([])
  const [bodyText, setBodyText] = useState('')
  const [sending, setSending] = useState(false)

  // Oversight Filter states
  const [filterSub, setFilterSub] = useState('ALL')
  const [filterSearch, setFilterSearch] = useState('')

  // PDF Print Ref
  const [pdfWire, setPdfWire] = useState(null)
  const pdfRef = useRef()

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => setSession(session))
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_e, s) => setSession(s))
    return () => subscription.unsubscribe()
  }, [])

  useEffect(() => {
    if (session?.user) loadAllData(session.user.id)
  }, [session])

  const loadAllData = async (uid) => {
    const [{ data: profile }, { data: staff }, { data: divs }, { data: wm }, { data: subs }] = await Promise.all([
      supabase.from('profiles').select('*, divisions(name, code)').eq('id', uid).single(),
      supabase.from('profiles').select('*, divisions(name, code)').order('rank_level'),
      supabase.from('divisions').select('*').order('name'),
      supabase.from('app_settings').select('value').eq('key', 'pdf_watermark').single(),
      supabase.rpc('get_subordinate_ids', { p_user_id: uid })
    ])

    setMe(profile)
    setAllStaff(staff || [])
    setDivisions(divs || [])
    if (wm) setWatermark(wm.value)

    const subordinateList = (subs || []).map(s => s.sub_id)
    setSubIds(subordinateList)

    // Fetch all canal wires (ordered newest first)
    const { data: allWires } = await supabase
      .from('canal_wires')
      .select('*')
      .order('created_at', { ascending: false })

    setWires(allWires || [])
  }

  const handleLogin = async (e) => {
    e.preventDefault()
    setLoading(true)
    setAuthError('')
    const { error } = await supabase.auth.signInWithPassword({
      email: toInternalEmail(loginId),
      password
    })
    if (error) setAuthError('Invalid ID or Password')
    setLoading(false)
  }

  const staffById = (id) => allStaff.find(s => s.id === id)

  const filterStaffList = (query, excludeIds) => {
    if (!query.trim()) return []
    const q = query.toLowerCase()
    return allStaff.filter(s =>
      !excludeIds.includes(s.id) &&
      s.rank_level > 0 &&
      (
        s.full_name.toLowerCase().includes(q) ||
        s.login_id.toLowerCase().includes(q) ||
        (s.mobile || '').includes(q) ||
        s.designation.toLowerCase().includes(q) ||
        (s.divisions?.name || '').toLowerCase().includes(q) ||
        (s.divisions?.code || '').toLowerCase().includes(q)
      )
    ).slice(0, 8)
  }

  const handleSendWire = async (e) => {
    e.preventDefault()
    if (selectedTo.length === 0) return alert('Please select at least one "To" recipient.')
    if (!bodyText.trim()) return alert('Please type the Canal Wire message.')

    setSending(true)
    const { data, error } = await supabase.rpc('send_canal_wire', {
      p_sender_id: me.id,
      p_to_ids: selectedTo.map(s => s.id),
      p_copy_ids: selectedCopy.map(s => s.id),
      p_body: bodyText.trim()
    })

    if (error) {
      alert('Error sending wire: ' + error.message)
    } else {
      alert(`Canal Wire Sent! Official Number: ${data.serial_no}`)
      setSelectedTo([])
      setSelectedCopy([])
      setBodyText('')
      await loadAllData(me.id)
      setTab('inbox')
    }
    setSending(false)
  }

  cconst downloadPDF = (wire) => {
    setPdfWire(wire)
    setTimeout(async () => {
      const element = pdfRef.current
      const fileName = `${wire.serial_no.replace('/', '_')}.pdf`
      const opt = {
        margin: 12,
        filename: fileName,
        image: { type: 'jpeg', quality: 0.98 },
        html2canvas: { scale: 2, useCORS: true },
        jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' }
      }

      if (Capacitor.isNativePlatform()) {
        const pdfBase64 = await html2pdf().set(opt).from(element).outputPdf('datauristring')
        const base64Data = pdfBase64.split(',')[1]
        const saved = await Filesystem.writeFile({
          path: fileName,
          data: base64Data,
          directory: Directory.Cache
        })
        await Share.share({
          title: fileName,
          url: saved.uri
        })
      } else {
        await html2pdf().set(opt).from(element).save()
      }
      setPdfWire(null)
    }, 200)
  }
  }

  const formatTimestamp = (iso) => {
    const d = new Date(iso)
    return d.toLocaleDateString('en-GB').replace(/\//g, '-') + ' ' +
      d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: true })
  }

  // ---------------- LOGIN SCREEN ----------------
  if (!session || !me) {
    return (
      <div style={styles.loginWrap}>
        <div style={styles.card}>
          <h2 style={{ textAlign: 'center', marginBottom: 4, color: '#0f172a' }}>ਨਹਿਰੀ ਤਾਰ (Nehri Taar)</h2>
          <p style={{ textAlign: 'center', color: '#64748b', fontSize: 13, marginBottom: 20 }}>
            Department of Water Resources — Official Dispatch
          </p>
          <form onSubmit={handleLogin} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <input
              style={styles.input}
              placeholder="Employee ID / HRMS ID"
              value={loginId}
              onChange={(e) => setLoginId(e.target.value)}
              required
            />
            <input
              style={styles.input}
              type="password"
              placeholder="Password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
            <button style={styles.primaryBtn} disabled={loading}>
              {loading ? 'Signing In...' : 'Log In'}
            </button>
          </form>
          {authError && <p style={{ color: 'crimson', fontSize: 13, marginTop: 10 }}>{authError}</p>}
        </div>
      </div>
    )
  }

  // Filter wires for My Box (Sent, To, or Copy)
  const myWires = wires.filter(w =>
    w.sender_id === me.id || w.to_ids.includes(me.id) || w.copy_ids.includes(me.id)
  )

  // Filter wires for Subordinate Oversight (Any wire where sender, to, or copy is in my subtree)
  const oversightWires = wires.filter(w => {
    const involved = [w.sender_id, ...w.to_ids, ...w.copy_ids]
    const inMyTree = involved.some(id => subIds.includes(id))
    if (!inMyTree) return false
    if (filterSub !== 'ALL' && !involved.includes(filterSub)) return false
    if (filterSearch.trim()) {
      const q = filterSearch.toLowerCase()
      return w.serial_no.toLowerCase().includes(q) || w.body.toLowerCase().includes(q)
    }
    return true
  })

  const subordinatesList = allStaff.filter(s => subIds.includes(s.id) && s.id !== me.id)

  return (
    <div style={{ maxWidth: 920, margin: '0 auto', padding: 12 }}>
      {/* TOP HEADER */}
      <div style={styles.headerBar}>
        <div>
          <strong style={{ fontSize: 18 }}>ਨਹਿਰੀ ਤਾਰ (Nehri Taar)</strong>
          <div style={{ fontSize: 12, opacity: 0.9 }}>
            {me.full_name} ({me.designation}) • {me.divisions?.name}
          </div>
        </div>
        <button onClick={() => supabase.auth.signOut()} style={styles.logoutBtn}>Logout</button>
      </div>

      {/* NAVIGATION TABS */}
      <div style={styles.navRow}>
        <button style={tab === 'inbox' ? styles.tabActive : styles.tabBtn} onClick={() => setTab('inbox')}>
          My Wires ({myWires.length})
        </button>
        <button style={tab === 'compose' ? styles.tabActive : styles.tabBtn} onClick={() => setTab('compose')}>
          + New Nehri Taar
        </button>
        {subordinatesList.length > 0 && (
          <button style={tab === 'oversight' ? styles.tabActive : styles.tabBtn} onClick={() => setTab('oversight')}>
            Subordinate Records ({oversightWires.length})
          </button>
        )}
        <button style={tab === 'password' ? styles.tabActive : styles.tabBtn} onClick={() => setTab('password')}>
          Change Password
        </button>
        {me.is_admin && (
          <button style={tab === 'admin' ? styles.tabActive : styles.tabBtn} onClick={() => setTab('admin')}>
            Admin Panel
          </button>
        )}
      </div>

      {/* TAB 1: MY WIRES */}
      {tab === 'inbox' && (
        <WireList wires={myWires} staffById={staffById} formatTimestamp={formatTimestamp} onDownload={downloadPDF} meId={me.id} />
      )}

      {/* TAB 2: COMPOSE NEHRI TAAR */}
      {tab === 'compose' && (
        <div style={styles.card}>
          <h3>Send Official Canal Wire (ਨਹਿਰੀ ਤਾਰ ਭੇਜੋ)</h3>
          <form onSubmit={handleSendWire} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            {/* TO FIELD */}
            <div>
              <label style={styles.label}>ਵੱਲ (To — Search by Name, HRMS ID, Mobile, Designation, Division):</label>
              <div style={styles.chipWrap}>
                {selectedTo.map(s => (
                  <span key={s.id} style={styles.chip}>
                    {s.full_name} ({s.designation})
                    <b onClick={() => setSelectedTo(selectedTo.filter(x => x.id !== s.id))} style={{ cursor: 'pointer', marginLeft: 6 }}>×</b>
                  </span>
                ))}
              </div>
              <input
                style={styles.input}
                placeholder="Type Name, HRMS ID, Mobile, or Division..."
                value={toSearch}
                onChange={(e) => setToSearch(e.target.value)}
              />
              {filterStaffList(toSearch, selectedTo.map(s => s.id)).map(s => (
                <div key={s.id} style={styles.dropdownItem} onClick={() => { setSelectedTo([...selectedTo, s]); setToSearch('') }}>
                  <b>{s.full_name}</b> — {s.designation} | ID: {s.login_id} | {s.divisions?.code} | Mob: {s.mobile}
                </div>
              ))}
            </div>

            {/* COPY FIELD */}
            <div>
              <label style={styles.label}>ਕਾਪੀ (Copy / CC — Optional):</label>
              <div style={styles.chipWrap}>
                {selectedCopy.map(s => (
                  <span key={s.id} style={styles.chip}>
                    {s.full_name} ({s.designation})
                    <b onClick={() => setSelectedCopy(selectedCopy.filter(x => x.id !== s.id))} style={{ cursor: 'pointer', marginLeft: 6 }}>×</b>
                  </span>
                ))}
              </div>
              <input
                style={styles.input}
                placeholder="Search officer for Copy..."
                value={copySearch}
                onChange={(e) => setCopySearch(e.target.value)}
              />
              {filterStaffList(copySearch, [...selectedTo, ...selectedCopy].map(s => s.id)).map(s => (
                <div key={s.id} style={styles.dropdownItem} onClick={() => { setSelectedCopy([...selectedCopy, s]); setCopySearch('') }}>
                  <b>{s.full_name}</b> — {s.designation} | ID: {s.login_id} | {s.divisions?.code}
                </div>
              ))}
            </div>

            {/* MESSAGE BODY */}
            <div>
              <label style={styles.label}>ਵੇਰਵਾ (Matter / Message Body — Punjabi or English):</label>
              <textarea
                rows={7}
                style={{ ...styles.input, lineHeight: 1.6 }}
                placeholder="ਇਸ ਨਹਿਰੀ ਤਾਰ ਰਾਹੀਂ ਆਪ ਜੀ ਨੂੰ ਸੂਚਿਤ ਕੀਤਾ ਜਾਂਦਾ ਹੈ ਕਿ..."
                value={bodyText}
                onChange={(e) => setBodyText(e.target.value)}
                required
              />
            </div>

            <button style={styles.primaryBtn} disabled={sending}>
              {sending ? 'Dispatching...' : 'Dispatch Permanent Nehri Taar'}
            </button>
          </form>
        </div>
      )}

      {/* TAB 3: SUBORDINATE OVERSIGHT */}
      {tab === 'oversight' && (
        <div>
          <div style={{ ...styles.card, marginBottom: 12, display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <select style={styles.input} value={filterSub} onChange={(e) => setFilterSub(e.target.value)}>
              <option value="ALL">All Officers Under My Command ({subordinatesList.length})</option>
              {subordinatesList.map(s => (
                <option key={s.id} value={s.id}>{s.designation} — {s.full_name} ({s.divisions?.code})</option>
              ))}
            </select>
            <input
              style={styles.input}
              placeholder="Search by Serial No (e.g. HKE/001) or keyword..."
              value={filterSearch}
              onChange={(e) => setFilterSearch(e.target.value)}
            />
          </div>
          <WireList wires={oversightWires} staffById={staffById} formatTimestamp={formatTimestamp} onDownload={downloadPDF} meId={me.id} />
        </div>
      )}

      {/* TAB 4: CHANGE PASSWORD */}
      {tab === 'password' && <ChangePasswordCard />}

      {/* TAB 5: ADMIN PANEL */}
      {tab === 'admin' && me.is_admin && (
        <AdminPanel
          divisions={divisions}
          allStaff={allStaff}
          watermark={watermark}
          onRefresh={() => loadAllData(me.id)}
        />
      )}

      {/* HIDDEN OFFICIAL PDF TEMPLATE (Renders matching your screenshot + watermark) */}
      {pdfWire && (
        <div style={{ position: 'fixed', left: '-9999px', top: 0 }}>
          <div ref={pdfRef} style={{
            width: '190mm', minHeight: '260mm', padding: '18mm', background: '#fff',
            color: '#000', position: 'relative', fontFamily: "'Noto Sans Gurmukhi', sans-serif", fontSize: '14pt'
          }}>
            {/* DIAGONAL WATERMARK */}
            <div style={{
              position: 'absolute', top: '42%', left: '10%', right: '10%', textAlign: 'center',
              transform: 'rotate(-32deg)', fontSize: '36pt', fontWeight: 'bold',
              color: 'rgba(180, 0, 0, 0.13)', pointerEvents: 'none', zIndex: 0, textTransform: 'uppercase'
            }}>
              {watermark}
            </div>

            <div style={{ position: 'relative', zIndex: 1 }}>
              <h2 style={{ textAlign: 'center', margin: '0 0 24px 0', fontSize: '18pt' }}>ਨਹਿਰੀ ਤਾਰ</h2>

              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 18 }}>
                <div><b>ਨੰਬਰ:</b> {pdfWire.serial_no}</div>
                <div><b>ਮਿਤੀ:</b> {formatTimestamp(pdfWire.created_at)}</div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 24, gap: 16 }}>
                <div style={{ width: '42%' }}>
                  <b>ਵੱਲੋਂ:</b> {staffById(pdfWire.sender_id)?.full_name}
                </div>
                <div style={{ width: '58%' }}>
                  <div style={{ marginBottom: 6 }}>
                    <b>ਵੱਲ:</b> {pdfWire.to_ids.map(id => {
                      const u = staffById(id)
                      return u ? `${u.full_name}, ${u.divisions?.name || ''}` : ''
                    }).join('; ')}
                  </div>
                  {pdfWire.copy_ids?.length > 0 && (
                    <div>
                      <b>ਕਾਪੀ:</b> {pdfWire.copy_ids.map(id => {
                        const u = staffById(id)
                        return u ? `${u.full_name}, ${u.divisions?.name || ''}` : ''
                      }).join('; ')}
                    </div>
                  )}
                </div>
              </div>

              <div style={{ whiteSpace: 'pre-wrap', lineHeight: 1.75, textAlign: 'justify', minHeight: '110mm' }}>
                {pdfWire.body}
              </div>

              <div style={{ textAlign: 'right', marginTop: 40, fontWeight: 'bold' }}>
                {staffById(pdfWire.sender_id)?.full_name}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

function WireList({ wires, staffById, formatTimestamp, onDownload, meId }) {
  if (wires.length === 0) return <div style={styles.card}>No Canal Wires found.</div>
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {wires.map(w => {
        const sender = staffById(w.sender_id)
        const roleTag = w.sender_id === meId ? 'SENT' : w.to_ids.includes(meId) ? 'TO ME' : w.copy_ids.includes(meId) ? 'COPY' : 'SUBORDINATE'
        return (
          <div key={w.id} style={styles.card}>
            <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, borderBottom: '1px solid #e2e8f0', paddingBottom: 8 }}>
              <div>
                <span style={styles.badge}>{w.serial_no}</span>
                <span style={{ ...styles.badge, background: '#e0f2fe', color: '#0369a1', marginLeft: 6 }}>{roleTag}</span>
              </div>
              <div style={{ fontSize: 12, color: '#475569' }}>
                <b>ਮਿਤੀ:</b> {formatTimestamp(w.created_at)}
              </div>
            </div>

            <div style={{ fontSize: 13, marginTop: 8, color: '#1e293b' }}>
              <div><b>ਵੱਲੋਂ (From):</b> {sender?.full_name} ({sender?.designation})</div>
              <div><b>ਵੱਲ (To):</b> {w.to_ids.map(id => staffById(id)?.full_name).join(', ')}</div>
              {w.copy_ids?.length > 0 && (
                <div><b>ਕਾਪੀ (Copy):</b> {w.copy_ids.map(id => staffById(id)?.full_name).join(', ')}</div>
              )}
            </div>

            <p style={{ whiteSpace: 'pre-wrap', background: '#f8fafc', padding: 10, borderRadius: 6, marginTop: 10, fontSize: 14 }}>
              {w.body}
            </p>

            <button onClick={() => onDownload(w)} style={styles.pdfBtn}>
              Download Official PDF
            </button>
          </div>
        )
      })}
    </div>
  )
}

function ChangePasswordCard() {
  const [newPass, setNewPass] = useState('')
  const [msg, setMsg] = useState('')

  const updatePass = async (e) => {
    e.preventDefault()
    if (newPass.length < 6) return setMsg('Password must be at least 6 characters.')
    const { error } = await supabase.auth.updateUser({ password: newPass })
    setMsg(error ? error.message : 'Password updated successfully!')
    setNewPass('')
  }

  return (
    <div style={styles.card}>
      <h3>Change Your Password</h3>
      <form onSubmit={updatePass} style={{ display: 'flex', flexDirection: 'column', gap: 12, maxWidth: 360 }}>
        <input style={styles.input} type="password" placeholder="Enter New Password (min 6 chars)" value={newPass} onChange={e => setNewPass(e.target.value)} required />
        <button style={styles.primaryBtn}>Update Password</button>
      </form>
      {msg && <p style={{ marginTop: 10, color: '#0f766e', fontWeight: 'bold' }}>{msg}</p>}
    </div>
  )
}

function AdminPanel({ divisions, allStaff, watermark, onRefresh }) {
  // Division Form
  const [divName, setDivName] = useState('')
  const [divCode, setDivCode] = useState('')

  // Watermark Form
  const [wmText, setWmText] = useState(watermark)

  // Staff Creation Form
  const [loginId, setLoginId] = useState('')
  const [pass, setPass] = useState('')
  const [fullName, setFullName] = useState('')
  const [designation, setDesignation] = useState('JE')
  const [mobile, setMobile] = useState('')
  const [divId, setDivId] = useState(divisions[0]?.id || '')
  const [seniorId, setSeniorId] = useState('')

  const rankMap = { PS: 1, CE: 2, SE: 3, XEN: 4, SDO: 5, JE: 6 }

  const addDivision = async (e) => {
    e.preventDefault()
    const { error } = await supabase.from('divisions').insert({ name: divName, code: divCode.toUpperCase() })
    if (error) return alert(error.message)
    setDivName(''); setDivCode('')
    onRefresh()
  }

  const saveWatermark = async () => {
    await supabase.from('app_settings').upsert({ key: 'pdf_watermark', value: wmText })
    alert('Watermark updated for all PDFs!')
    onRefresh()
  }

  const createStaff = async (e) => {
    e.preventDefault()
    const { data, error } = await adminAuthClient.auth.signUp({
      email: toInternalEmail(loginId),
      password: pass
    })
    if (error) return alert('Auth Error: ' + error.message)

    const { error: profErr } = await supabase.from('profiles').insert({
      id: data.user.id,
      login_id: loginId.trim(),
      full_name: fullName.trim(),
      designation,
      rank_level: rankMap[designation] || 6,
      mobile,
      division_id: divId,
      senior_id: seniorId || null
    })
    if (profErr) return alert('Profile Error: ' + profErr.message)

    alert(`Created ID: ${loginId} successfully!`)
    setLoginId(''); setPass(''); setFullName(''); setMobile('')
    onRefresh()
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* WATERMARK SETTING */}
      <div style={styles.card}>
        <h3>1. PDF Watermark Setting</h3>
        <div style={{ display: 'flex', gap: 8 }}>
          <input style={styles.input} value={wmText} onChange={e => setWmText(e.target.value)} />
          <button onClick={saveWatermark} style={styles.primaryBtn}>Save Watermark</button>
        </div>
      </div>

      {/* ADD DIVISION */}
      <div style={styles.card}>
        <h3>2. Create Division & Serial Code</h3>
        <form onSubmit={addDivision} style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <input style={styles.input} placeholder="Division Name (e.g. ਹਰੀਕੇ ਨਹਿਰ ਮੰਡਲ)" value={divName} onChange={e => setDivName(e.target.value)} required />
          <input style={styles.input} placeholder="Code (e.g. HKE)" value={divCode} onChange={e => setDivCode(e.target.value)} required />
          <button style={styles.primaryBtn}>Add Division</button>
        </form>
      </div>

      {/* CREATE STAFF & MAP HIERARCHY */}
      <div style={styles.card}>
        <h3>3. Create Staff ID, Designation & Hierarchy Mapping</h3>
        <form onSubmit={createStaff} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <input style={styles.input} placeholder="Login ID / HRMS ID (e.g. 104521)" value={loginId} onChange={e => setLoginId(e.target.value)} required />
          <input style={styles.input} placeholder="Initial Password (min 6 chars)" value={pass} onChange={e => setPass(e.target.value)} required />
          <input style={styles.input} placeholder="Full Name with Rank (e.g. ਜੇ.ਈ. ਸੰਦੀਪ ਗਰਗ)" value={fullName} onChange={e => setFullName(e.target.value)} required />
          <input style={styles.input} placeholder="Mobile Number" value={mobile} onChange={e => setMobile(e.target.value)} />

          <label style={styles.label}>Designation:</label>
          <select style={styles.input} value={designation} onChange={e => setDesignation(e.target.value)}>
            <option value="PS">Principal Secretary (PS)</option>
            <option value="CE">Chief Engineer (CE)</option>
            <option value="SE">Superintending Engineer (SE)</option>
            <option value="XEN">Executive Engineer (XEN)</option>
            <option value="SDO">Sub-Divisional Officer (SDO)</option>
            <option value="JE">Junior Engineer (JE)</option>
          </select>

          <label style={styles.label}>Division (Determines Serial Prefix):</label>
          <select style={styles.input} value={divId} onChange={e => setDivId(e.target.value)} required>
            {divisions.map(d => <option key={d.id} value={d.id}>{d.name} ({d.code})</option>)}
          </select>

          <label style={styles.label}>Immediate Reporting Senior Officer:</label>
          <select style={styles.input} value={seniorId} onChange={e => setSeniorId(e.target.value)}>
            <option value="">-- Top Level / None --</option>
            {allStaff.filter(s => s.rank_level > 0).map(s => (
              <option key={s.id} value={s.id}>{s.designation} — {s.full_name} ({s.divisions?.code})</option>
            ))}
          </select>

          <button style={styles.primaryBtn}>Create Staff Account</button>
        </form>
      </div>
    </div>
  )
}

const styles = {
  loginWrap: { minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 },
  card: { background: '#fff', padding: 18, borderRadius: 10, boxShadow: '0 1px 4px rgba(0,0,0,0.08)' },
  headerBar: { background: '#0f172a', color: '#fff', padding: '14px 18px', borderRadius: 10, display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  navRow: { display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 14 },
  tabBtn: { padding: '8px 14px', borderRadius: 8, border: '1px solid #cbd5e1', background: '#fff', cursor: 'pointer', fontWeight: 600 },
  tabActive: { padding: '8px 14px', borderRadius: 8, border: 'none', background: '#0284c7', color: '#fff', cursor: 'pointer', fontWeight: 600 },
  input: { padding: '10px 12px', borderRadius: 6, border: '1px solid #cbd5e1', fontSize: 14, width: '100%', boxSizing: 'border-box' },
  primaryBtn: { padding: '10px 16px', borderRadius: 6, border: 'none', background: '#0284c7', color: '#fff', fontWeight: 600, cursor: 'pointer' },
  logoutBtn: { padding: '6px 12px', borderRadius: 6, border: '1px solid #475569', background: 'transparent', color: '#fff', cursor: 'pointer' },
  pdfBtn: { padding: '8px 14px', borderRadius: 6, border: 'none', background: '#0f766e', color: '#fff', fontWeight: 600, cursor: 'pointer' },
  label: { fontSize: 13, fontWeight: 600, color: '#334155', display: 'block', marginBottom: 4 },
  chipWrap: { display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 6 },
  chip: { background: '#e0f2fe', color: '#0369a1', padding: '4px 10px', borderRadius: 16, fontSize: 12, fontWeight: 600 },
  dropdownItem: { padding: '8px 12px', border: '1px solid #e2e8f0', background: '#f8fafc', cursor: 'pointer', fontSize: 13 },
  badge: { background: '#fef3c7', color: '#92400e', padding: '3px 8px', borderRadius: 4, fontSize: 12, fontWeight: 700 }
}