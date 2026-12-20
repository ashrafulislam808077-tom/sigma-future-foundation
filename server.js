const express = require('express');
const fs = require('fs');
const path = require('path');
const multer = require('multer');

const app = express();
const PORT = process.env.PORT || 5000;
const DATA_FILE = path.join(__dirname, 'data.json');
const UPLOAD_DIR = path.join(__dirname, 'uploads');

if (!fs.existsSync(UPLOAD_DIR)) {
    fs.mkdirSync(UPLOAD_DIR, { recursive: true });
}

const storage = multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, UPLOAD_DIR),
    filename: (_req, file, cb) => {
        const safeName = file.originalname.replace(/[^a-zA-Z0-9._-]/g, '_');
        cb(null, `${Date.now()}-${safeName}`);
    }
});
const upload = multer({ storage });

app.use(express.json());
app.use(express.static(__dirname));
app.use('/uploads', express.static(UPLOAD_DIR));

const DEFAULT_ADMIN = {
    id: '202401',
    name: 'Mahmudul Hassan Fahad',
    password: 'sigma123',        // Member Account password for ID 202401
    adminPassword: 'admin123',   // Admin Control Panel password for ID 202401
    role: 'ADMIN',
    bloodGroup: 'O+',
    phone: '01700000000',
    email: 'admin@sigmafuture.org',
    division: 'Mymensingh',
    zone: 'Mymensingh Sadar',
    address: 'Mymensingh City Corporation, Mymensingh Sadar',
    openingPaid: 0,
    due: 0,
    nominees: []
};

let store = {
    members: [DEFAULT_ADMIN],
    payments: [],
    expenses: [],
    committees: [],
    notices: [],
    gallery: [],
    siteUsers: [],
    loginLogs: [],
    activityLogs: []
};

function normalizeStore() {
    if (!Array.isArray(store.members) || store.members.length === 0) {
        store.members = [DEFAULT_ADMIN];
    }
    store.members = store.members.map(m => {
        const isPrimaryAdmin = String(m.id) === '202401';
        return {
            ...m,
            id: String(m.id),
            password: m.password || 'sigma123',
            adminPassword: m.adminPassword || (isPrimaryAdmin ? 'admin123' : ''),
            role: isPrimaryAdmin ? 'ADMIN' : (m.role || 'MEMBER'),
            openingPaid: parseFloat(m.openingPaid) || 0,
            due: parseFloat(m.due) || 0,
            nominees: Array.isArray(m.nominees) ? m.nominees : []
        };
    });

    if (!Array.isArray(store.payments)) store.payments = [];
    if (!Array.isArray(store.expenses)) store.expenses = [];
    if (!Array.isArray(store.committees)) store.committees = [];
    if (!Array.isArray(store.notices)) store.notices = [];
    if (!Array.isArray(store.gallery)) store.gallery = [];
    if (!Array.isArray(store.siteUsers)) store.siteUsers = [];
    if (!Array.isArray(store.loginLogs)) store.loginLogs = [];
    if (!Array.isArray(store.activityLogs)) store.activityLogs = [];
}

function loadData() {
    try {
        if (fs.existsSync(DATA_FILE)) {
            const raw = fs.readFileSync(DATA_FILE, 'utf8');
            const parsed = JSON.parse(raw);
            if (parsed && typeof parsed === 'object') {
                store = { ...store, ...parsed };
            }
        }
    } catch (err) {
        console.error('Error loading data.json:', err.message);
    }
    normalizeStore();
}

function saveData() {
    normalizeStore();
    try {
        fs.writeFileSync(DATA_FILE, JSON.stringify(store, null, 2), 'utf8');
    } catch (err) {
        console.error('Error saving data.json:', err.message);
    }
}

loadData();
saveData();

function addActivityLog({ actionType, details, actorId = 'SYSTEM', actorName = 'System', changes = [], meta = null, snapshot = null }) {
    store.activityLogs.unshift({
        id: `LOG-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        actionType,
        details,
        actorId,
        actorName,
        time: new Date().toLocaleString('en-GB'),
        changes: Array.isArray(changes) ? changes : [],
        meta,
        snapshot,
        restored: false
    });
    if (store.activityLogs.length > 500) {
        store.activityLogs = store.activityLogs.slice(0, 500);
    }
}

function generateNextMemberId() {
    const numericIds = store.members
        .map(m => parseInt(String(m.id).replace(/\D/g, ''), 10))
        .filter(n => !Number.isNaN(n) && n >= 202401);
    const maxId = numericIds.length > 0 ? Math.max(...numericIds) : 202401;
    return String(maxId + 1);
}

// ---------- AUTH & PASSWORD (DUAL PASSWORD FOR ADMIN/MEMBER) ----------
app.post('/api/admin/login', (req, res) => {
    const memberId = String(req.body.memberId || '').trim();
    const password = String(req.body.password || '');

    const user = store.members.find(m => String(m.id).trim().toLowerCase() === memberId.toLowerCase());
    if (!user) {
        return res.status(401).json({ success: false, message: 'Invalid Member ID or Password!' });
    }

    const hasAdminPass = Boolean(user.adminPassword && String(user.adminPassword).trim() !== '');
    const matchedAdminPass = hasAdminPass && String(user.adminPassword) === password;
    const matchedMemberPass = String(user.password) === password;

    if (!matchedAdminPass && !matchedMemberPass) {
        return res.status(401).json({ success: false, message: 'Invalid Member ID or Password!' });
    }

    const isAdmin = matchedAdminPass;
    const activeRole = isAdmin ? 'ADMIN' : 'MEMBER';

    store.loginLogs.unshift({
        id: `LOGIN-${Date.now()}`,
        memberId: user.id,
        memberName: user.name,
        division: user.division || '',
        zone: user.zone || user.division || '',
        role: activeRole,
        loginTime: new Date().toLocaleString('en-GB')
    });
    if (store.loginLogs.length > 300) {
        store.loginLogs = store.loginLogs.slice(0, 300);
    }
    saveData();

    const { password: _pw, adminPassword: _apw, ...safeUser } = user;
    res.json({
        success: true,
        user: { ...safeUser, role: activeRole },
        role: activeRole.toLowerCase(),
        isAdmin
    });
});

app.post('/api/members/:id/change-password', (req, res) => {
    const member = store.members.find(m => String(m.id) === String(req.params.id));
    if (!member) {
        return res.status(404).json({ success: false, message: 'Member not found!' });
    }

    const { currentPassword, newPassword, passwordType } = req.body;
    if (!newPassword || String(newPassword).trim().length < 4) {
        return res.status(400).json({ success: false, message: 'New password must be at least 4 characters!' });
    }

    if (String(passwordType || '').toLowerCase() === 'admin') {
        if (String(member.adminPassword || '') !== String(currentPassword || '')) {
            return res.status(400).json({ success: false, message: 'Current admin password is incorrect!' });
        }
        member.adminPassword = String(newPassword);
    } else {
        if (String(member.password) !== String(currentPassword || '')) {
            return res.status(400).json({ success: false, message: 'Current password is incorrect!' });
        }
        member.password = String(newPassword);
    }

    addActivityLog({
        actionType: 'CHANGE_PASSWORD',
        details: `Password updated for ${member.name} (${member.id})`,
        actorId: member.id,
        actorName: member.name
    });
    saveData();
    res.json({ success: true, message: 'Password updated successfully!' });
});

app.post('/api/members/:id/reset-password', (req, res) => {
    const member = store.members.find(m => String(m.id) === String(req.params.id));
    if (!member) {
        return res.status(404).json({ success: false, message: 'Member not found!' });
    }

    const defaultPassword = 'sigma123';
    member.password = defaultPassword;
    addActivityLog({
        actionType: 'RESET_PASSWORD',
        details: `Reset password for ${member.name} (${member.id}) to default`,
        actorId: req.body.actorId || '202401',
        actorName: req.body.actorName || 'Admin'
    });
    saveData();
    res.json({ success: true, defaultPassword });
});

// ---------- DASHBOARD & BACKUP ----------
app.get('/api/dashboard', (_req, res) => {
    const totalOpeningBalance = store.members.reduce((sum, m) => sum + (parseFloat(m.openingPaid) || 0), 0);
    const totalDue = store.members.reduce((sum, m) => sum + (parseFloat(m.due) || 0), 0);

    const regularApproved = store.payments.filter(
        p => String(p.status).toUpperCase() === 'APPROVED' && String(p.paymentType || '').toLowerCase() !== 'advance'
    );
    const advanceApproved = store.payments.filter(
        p => String(p.status).toUpperCase() === 'APPROVED' && String(p.paymentType || '').toLowerCase() === 'advance'
    );
    const advancePending = store.payments.filter(
        p => String(p.status).toUpperCase() === 'PENDING' && String(p.paymentType || '').toLowerCase() === 'advance'
    );

    const approvedRegularSum = regularApproved.reduce((sum, p) => sum + (parseFloat(p.amount) || 0), 0);
    const approvedTotal = totalOpeningBalance + approvedRegularSum;
    const advanceApprovedTotal = advanceApproved.reduce((sum, p) => sum + (parseFloat(p.amount) || 0), 0);
    const advancePendingTotal = advancePending.reduce((sum, p) => sum + (parseFloat(p.amount) || 0), 0);
    const totalExpense = store.expenses.reduce((sum, e) => sum + (parseFloat(e.amount) || 0), 0);
    const pendingApprovals = store.payments.filter(p => String(p.status).toUpperCase() === 'PENDING').length;

    const netAvailableFund = approvedTotal + advanceApprovedTotal - totalExpense;

    res.json({
        totalOpeningBalance,
        totalDue,
        approvedTotal,
        advanceApprovedTotal,
        advancePendingTotal,
        advanceApprovedCount: advanceApproved.length,
        advancePendingCount: advancePending.length,
        totalExpense,
        netAvailableFund,
        pendingApprovals
    });
});

app.get('/api/admin/backup', (_req, res) => {
    const safeBackup = {
        ...store,
        members: store.members.map(({ password: _pw, adminPassword: _apw, ...rest }) => rest),
        exportedAt: new Date().toISOString()
    };
    res.setHeader('Content-Disposition', 'attachment; filename="sigma_foundation_backup.json"');
    res.json(safeBackup);
});

// ---------- AUTOMATIC MONTHLY DUE ----------
app.post('/api/admin/generate-monthly-due', (req, res) => {
    const monthLabel = String(req.body.monthLabel || '').trim();
    const monthlyAmount = parseFloat(req.body.monthlyAmount);
    const forceDuplicate = Boolean(req.body.forceDuplicate);

    if (!monthLabel || Number.isNaN(monthlyAmount) || monthlyAmount <= 0) {
        return res.status(400).json({ success: false, message: 'Valid target month and amount are required.' });
    }

    const alreadyGenerated = store.activityLogs.some(
        log => log.actionType === 'GENERATE_MONTHLY_DUE' && !log.restored && log.meta && log.meta.monthLabel === monthLabel
    );

    if (alreadyGenerated && !forceDuplicate) {
        return res.status(409).json({
            duplicateWarning: true,
            message: `Monthly due for "${monthLabel}" has already been generated.`
        });
    }

    const previousDues = store.members.map(m => ({ id: m.id, name: m.name, prevDue: parseFloat(m.due) || 0 }));
    store.members.forEach(m => {
        m.due = (parseFloat(m.due) || 0) + monthlyAmount;
    });

    addActivityLog({
        actionType: 'GENERATE_MONTHLY_DUE',
        details: `Added ৳ ${monthlyAmount} due for ${monthLabel} to ${store.members.length} member(s)`,
        actorId: req.body.actorId || '202401',
        actorName: req.body.actorName || 'Admin',
        meta: {
            monthLabel,
            monthlyAmount: `৳ ${monthlyAmount}`,
            memberCount: store.members.length
        },
        snapshot: {
            type: 'monthly_due',
            data: previousDues
        }
    });

    saveData();
    res.json({ success: true, message: `Monthly due of ৳ ${monthlyAmount} applied for ${monthLabel}.` });
});

// ---------- MEMBERS ----------
app.get('/api/members', (_req, res) => {
    const safeMembers = store.members.map(({ password: _pw, adminPassword: _apw, ...rest }) => rest);
    res.json(safeMembers);
});

app.get('/api/members/:id', (req, res) => {
    const member = store.members.find(m => String(m.id) === String(req.params.id));
    if (!member) return res.status(404).json({ message: 'Member not found' });
    const { password: _pw, adminPassword: _apw, ...safeMember } = member;
    res.json(safeMember);
});

app.post('/api/members', (req, res) => {
    const id = generateNextMemberId();
    const zone = req.body.division || req.body.zone || '';
    const newMember = {
        id,
        name: String(req.body.name || '').trim(),
        bloodGroup: String(req.body.bloodGroup || '').trim(),
        password: String(req.body.password || '').trim() || 'sigma123',
        adminPassword: String(req.body.adminPassword || '').trim(),
        role: 'MEMBER',
        phone: String(req.body.phone || '').trim(),
        email: String(req.body.email || '').trim(),
        division: zone,
        zone,
        address: String(req.body.address || '').trim(),
        openingPaid: parseFloat(req.body.openingPaid) || 0,
        due: parseFloat(req.body.due) || 0,
        nominees: Array.isArray(req.body.nominees) ? req.body.nominees : []
    };

    store.members.push(newMember);
    addActivityLog({
        actionType: 'CREATE_MEMBER',
        details: `Added new member ${newMember.name} (${newMember.id})`,
        actorId: req.body.actorId || '202401',
        actorName: req.body.actorName || 'Admin',
        meta: {
            'Member ID': newMember.id,
            'Name': newMember.name,
            'Opening Paid': `৳ ${newMember.openingPaid}`,
            'Opening Due': `৳ ${newMember.due}`
        }
    });
    saveData();
    const { password: _pw, adminPassword: _apw, ...safeMember } = newMember;
    res.json({ success: true, member: safeMember });
});

app.put('/api/members/:id', (req, res) => {
    const member = store.members.find(m => String(m.id) === String(req.params.id));
    if (!member) return res.status(404).json({ success: false, message: 'Member not found' });

    const beforeSnapshot = JSON.parse(JSON.stringify(member));
    const zone = req.body.division || req.body.zone || member.division || '';

    const updatedName = req.body.name !== undefined ? String(req.body.name).trim() : member.name;
    const updatedBlood = req.body.bloodGroup !== undefined ? String(req.body.bloodGroup).trim() : member.bloodGroup;
    const updatedPhone = req.body.phone !== undefined ? String(req.body.phone).trim() : member.phone;
    const updatedEmail = req.body.email !== undefined ? String(req.body.email).trim() : member.email;
    const updatedAddress = req.body.address !== undefined ? String(req.body.address).trim() : member.address;
    const updatedOpening = req.body.openingPaid !== undefined ? (parseFloat(req.body.openingPaid) || 0) : member.openingPaid;
    const updatedDue = req.body.due !== undefined ? (parseFloat(req.body.due) || 0) : member.due;
    const updatedNominees = Array.isArray(req.body.nominees) ? req.body.nominees : member.nominees;

    const changes = [];
    const track = (field, oldVal, newVal) => {
        const o = String(oldVal ?? '').trim();
        const n = String(newVal ?? '').trim();
        if (o !== n) changes.push({ field, before: o || '(empty)', after: n || '(empty)' });
    };

    track('Name', beforeSnapshot.name, updatedName);
    track('Blood Group', beforeSnapshot.bloodGroup, updatedBlood);
    track('Phone', beforeSnapshot.phone, updatedPhone);
    track('Email', beforeSnapshot.email, updatedEmail);
    track('Zone', beforeSnapshot.division, zone);
    track('Address', beforeSnapshot.address, updatedAddress);
    track('Opening Paid', `৳ ${beforeSnapshot.openingPaid || 0}`, `৳ ${updatedOpening}`);
    track('Due', `৳ ${beforeSnapshot.due || 0}`, `৳ ${updatedDue}`);

    member.name = updatedName;
    member.bloodGroup = updatedBlood;
    member.phone = updatedPhone;
    member.email = updatedEmail;
    member.division = zone;
    member.zone = zone;
    member.address = updatedAddress;
    member.openingPaid = updatedOpening;
    member.due = updatedDue;
    member.nominees = updatedNominees;
    if (req.body.password && String(req.body.password).trim()) {
        member.password = String(req.body.password).trim();
        changes.push({ field: 'Member Password', before: '********', after: '(Updated)' });
    }
    if (req.body.adminPassword !== undefined && String(req.body.adminPassword).trim()) {
        member.adminPassword = String(req.body.adminPassword).trim();
        changes.push({ field: 'Admin Password', before: '********', after: '(Updated)' });
    }

    addActivityLog({
        actionType: 'EDIT_MEMBER',
        details: `Edited member ${member.name} (${member.id}) - ${changes.length} field(s) updated`,
        actorId: req.body.actorId || '202401',
        actorName: req.body.actorName || 'Admin',
        changes,
        snapshot: { type: 'member_edit', data: beforeSnapshot }
    });

    saveData();
    const { password: _pw, adminPassword: _apw, ...safeMember } = member;
    res.json({ success: true, member: safeMember });
});

app.delete('/api/members/:id', (req, res) => {
    const id = String(req.params.id);
    if (id === '202401') {
        return res.status(400).json({ success: false, message: 'Cannot delete primary admin account!' });
    }
    const idx = store.members.findIndex(m => String(m.id) === id);
    if (idx === -1) return res.status(404).json({ success: false, message: 'Member not found' });

    const [removed] = store.members.splice(idx, 1);
    addActivityLog({
        actionType: 'DELETE_MEMBER',
        details: `Deleted member ${removed.name} (${removed.id})`,
        actorId: req.body.actorId || '202401',
        actorName: req.body.actorName || 'Admin',
        snapshot: { type: 'member_delete', data: removed }
    });
    saveData();
    res.json({ success: true });
});

// ---------- PAYMENTS & EDIT HISTORY ----------
app.get('/api/payments', (req, res) => {
    const status = String(req.query.status || 'ALL').toUpperCase();
    const search = String(req.query.search || '').trim().toLowerCase();
    const memberId = String(req.query.memberId || '').trim();

    let list = [...store.payments];

    if (memberId) {
        list = list.filter(p => String(p.memberId) === memberId);
    }
    if (status && status !== 'ALL') {
        list = list.filter(p => String(p.status).toUpperCase() === status);
    }
    if (search) {
        list = list.filter(p =>
            String(p.id || '').toLowerCase().includes(search) ||
            String(p.memberName || '').toLowerCase().includes(search) ||
            String(p.memberId || '').toLowerCase().includes(search) ||
            String(p.paymentType || '').toLowerCase().includes(search) ||
            String(p.paymentMonth || '').toLowerCase().includes(search) ||
            String(p.receivedBy || '').toLowerCase().includes(search) ||
            String(p.notes || '').toLowerCase().includes(search)
        );
    }

    res.json(list);
});

app.post('/api/payments', upload.single('slip'), (req, res) => {
    const member = store.members.find(m => String(m.id) === String(req.body.memberId));
    if (!member) {
        return res.status(404).json({ success: false, message: 'Member not found!' });
    }

    const paymentType = req.body.paymentType || 'Monthly';
    const paymentMonth = paymentType === 'Monthly' ? String(req.body.paymentMonth || '').trim() : '';
    const advanceMonthsCount = paymentType === 'Advance' ? String(req.body.advanceMonthsCount || '').trim() : '';
    const advanceMonthsList = paymentType === 'Advance' ? String(req.body.advanceMonthsList || '').trim() : '';
    const amount = parseFloat(req.body.amount) || 0;
    const slipDate = req.body.slipDate || new Date().toISOString().slice(0, 10);
    const forceDuplicate = String(req.body.forceDuplicate || '').toLowerCase() === 'true';

    if (amount <= 0) {
        return res.status(400).json({ success: false, message: 'Valid payment amount is required.' });
    }

    if (paymentType === 'Monthly' && paymentMonth && !forceDuplicate) {
        const duplicate = store.payments.find(
            p => String(p.memberId) === String(member.id) &&
                 p.paymentType === 'Monthly' &&
                 String(p.paymentMonth || '').toLowerCase() === paymentMonth.toLowerCase() &&
                 String(p.status).toUpperCase() !== 'REJECTED'
        );
        if (duplicate) {
            return res.status(409).json({
                duplicateWarning: true,
                message: `A monthly payment for ${member.name} (${paymentMonth}) already exists (${duplicate.id}).`
            });
        }
    }

    const yr = new Date().getFullYear();
    const seq = String(store.payments.length + 1).padStart(6, '0');
    const newPayment = {
        id: `PAY-${yr}-${seq}`,
        memberId: member.id,
        memberName: member.name,
        paymentType,
        paymentMonth,
        advanceMonthsCount,
        advanceMonthsList,
        amount,
        receivedBy: req.body.receivedBy || 'Bank Account',
        notes: req.body.notes || '',
        slipDate,
        slipFile: req.file ? `/uploads/${req.file.filename}` : '',
        status: 'PENDING',
        submittedBy: req.body.actorName || member.name,
        submittedAt: new Date().toLocaleString('en-GB')
    };

    store.payments.unshift(newPayment);
    addActivityLog({
        actionType: 'CREATE_PAYMENT',
        details: `Recorded ${newPayment.paymentType} payment of ৳ ${newPayment.amount} (${newPayment.id}) for ${member.name}`,
        actorId: req.body.actorId || member.id,
        actorName: req.body.actorName || member.name,
        meta: {
            'Payment ID': newPayment.id,
            'Member': `${member.name} (${member.id})`,
            'Type': newPayment.paymentType,
            'Amount': `৳ ${newPayment.amount}`,
            'Date': newPayment.slipDate
        }
    });
    saveData();
    res.json({ success: true, payment: newPayment });
});

app.put('/api/payments/:id', (req, res) => {
    const payId = String(req.params.id);
    const payment = store.payments.find(p => String(p.id) === payId);
    if (!payment) {
        return res.status(404).json({ success: false, message: 'Payment record not found!' });
    }

    const beforeSnapshot = JSON.parse(JSON.stringify(payment));

    const {
        memberId,
        status,
        paymentType,
        paymentMonth,
        advanceMonthsCount,
        advanceMonthsList,
        receivedBy,
        slipDate,
        amount,
        notes,
        actorId,
        actorName
    } = req.body;

    const targetMember = store.members.find(m => String(m.id) === String(memberId || payment.memberId));
    const newMemberId = targetMember ? targetMember.id : payment.memberId;
    const newMemberName = targetMember ? targetMember.name : payment.memberName;
    const newStatus = String(status || payment.status).toUpperCase();
    const newType = paymentType || payment.paymentType;
    const newAmount = parseFloat(amount);
    if (Number.isNaN(newAmount) || newAmount <= 0) {
        return res.status(400).json({ success: false, message: 'Valid amount is required.' });
    }

    const newMonth = newType === 'Monthly' ? String(paymentMonth || '').trim() : '';
    const newAdvCount = newType === 'Advance' ? String(advanceMonthsCount || '').trim() : '';
    const newAdvList = newType === 'Advance' ? String(advanceMonthsList || '').trim() : '';
    const newReceiver = receivedBy || payment.receivedBy;
    const newDate = slipDate || payment.slipDate;
    const newNotes = notes !== undefined ? String(notes) : String(payment.notes || '');

    const oldIsRegularApproved = String(beforeSnapshot.status).toUpperCase() === 'APPROVED' &&
                                 String(beforeSnapshot.paymentType || '').toLowerCase() !== 'advance';
    const newIsRegularApproved = newStatus === 'APPROVED' &&
                                 String(newType || '').toLowerCase() !== 'advance';

    if (oldIsRegularApproved) {
        const oldMem = store.members.find(m => String(m.id) === String(beforeSnapshot.memberId));
        if (oldMem) {
            oldMem.due = (parseFloat(oldMem.due) || 0) + (parseFloat(beforeSnapshot.amount) || 0);
        }
    }
    if (newIsRegularApproved && targetMember) {
        targetMember.due = Math.max(0, (parseFloat(targetMember.due) || 0) - newAmount);
    }

    const changes = [];
    const trackChange = (field, oldVal, newVal) => {
        const o = String(oldVal ?? '').trim();
        const n = String(newVal ?? '').trim();
        if (o !== n) {
            changes.push({ field, before: o || '(empty)', after: n || '(empty)' });
        }
    };

    trackChange('Member', `${beforeSnapshot.memberName} (${beforeSnapshot.memberId})`, `${newMemberName} (${newMemberId})`);
    trackChange('Status', beforeSnapshot.status, newStatus);
    trackChange('Payment Type', beforeSnapshot.paymentType, newType);
    trackChange('Amount', `৳ ${beforeSnapshot.amount}`, `৳ ${newAmount}`);
    trackChange('Payment Month', beforeSnapshot.paymentMonth, newMonth);
    trackChange('Advance Months Count', beforeSnapshot.advanceMonthsCount, newAdvCount);
    trackChange('Advance Months List', beforeSnapshot.advanceMonthsList, newAdvList);
    trackChange('Receiver / Method', beforeSnapshot.receivedBy, newReceiver);
    trackChange('Slip Date', beforeSnapshot.slipDate, newDate);
    trackChange('Notes', beforeSnapshot.notes, newNotes);

    payment.memberId = newMemberId;
    payment.memberName = newMemberName;
    payment.status = newStatus;
    payment.paymentType = newType;
    payment.paymentMonth = newMonth;
    payment.advanceMonthsCount = newAdvCount;
    payment.advanceMonthsList = newAdvList;
    payment.receivedBy = newReceiver;
    payment.slipDate = newDate;
    payment.amount = newAmount;
    payment.notes = newNotes;

    addActivityLog({
        actionType: 'EDIT_PAYMENT',
        details: `Edited payment slip ${payment.id} (${payment.memberName}) - ${changes.length} field(s) updated`,
        actorId: actorId || '202401',
        actorName: actorName || 'Admin',
        changes,
        meta: {
            'Payment ID': payment.id,
            'Member': `${payment.memberName} (${payment.memberId})`,
            'Current Amount': `৳ ${payment.amount}`,
            'Current Status': payment.status
        },
        snapshot: {
            type: 'payment_edit',
            data: beforeSnapshot
        }
    });

    saveData();
    res.json({ success: true, payment, changes });
});

app.patch('/api/payments/:id/status', (req, res) => {
    const payment = store.payments.find(p => String(p.id) === String(req.params.id));
    if (!payment) return res.status(404).json({ success: false, message: 'Payment not found' });

    const prevStatus = String(payment.status).toUpperCase();
    const nextStatus = String(req.body.status || '').toUpperCase();
    payment.status = nextStatus;

    const isRegular = String(payment.paymentType || '').toLowerCase() !== 'advance';
    const member = store.members.find(m => String(m.id) === String(payment.memberId));
    const amt = parseFloat(payment.amount) || 0;

    if (isRegular && member) {
        if (prevStatus !== 'APPROVED' && nextStatus === 'APPROVED') {
            member.due = Math.max(0, (parseFloat(member.due) || 0) - amt);
        } else if (prevStatus === 'APPROVED' && nextStatus !== 'APPROVED') {
            member.due = (parseFloat(member.due) || 0) + amt;
        }
    }

    addActivityLog({
        actionType: 'UPDATE_PAYMENT_STATUS',
        details: `Marked payment ${payment.id} (${payment.memberName}) as ${nextStatus}`,
        actorId: req.body.actorId || '202401',
        actorName: req.body.actorName || 'Admin',
        changes: [{ field: 'Status', before: prevStatus, after: nextStatus }]
    });

    saveData();
    res.json({ success: true, payment });
});

app.delete('/api/payments/:id', (req, res) => {
    const idx = store.payments.findIndex(p => String(p.id) === String(req.params.id));
    if (idx === -1) return res.status(404).json({ success: false, message: 'Payment not found' });

    const [removed] = store.payments.splice(idx, 1);
    addActivityLog({
        actionType: 'DELETE_PAYMENT',
        details: `Deleted payment ${removed.id} (${removed.memberName}, ৳ ${removed.amount})`,
        actorId: req.body.actorId || '202401',
        actorName: req.body.actorName || 'Admin',
        snapshot: { type: 'payment_delete', data: removed }
    });
    saveData();
    res.json({ success: true });
});

// ---------- EXPENSES ----------
app.get('/api/expenses', (_req, res) => {
    res.json(store.expenses);
});

app.post('/api/expenses', (req, res) => {
    const newExpense = {
        id: `EXP-${Date.now()}`,
        category: String(req.body.category || 'General').trim(),
        title: String(req.body.title || '').trim(),
        amount: parseFloat(req.body.amount) || 0,
        spentBy: String(req.body.spentBy || '').trim(),
        date: req.body.date || new Date().toISOString().slice(0, 10),
        notes: String(req.body.notes || '').trim()
    };
    store.expenses.unshift(newExpense);
    addActivityLog({
        actionType: 'CREATE_EXPENSE',
        details: `Recorded expense "${newExpense.title}" (৳ ${newExpense.amount})`,
        actorId: req.body.actorId || '202401',
        actorName: req.body.actorName || 'Admin'
    });
    saveData();
    res.json({ success: true, expense: newExpense });
});

app.delete('/api/expenses/:id', (req, res) => {
    const idx = store.expenses.findIndex(e => String(e.id) === String(req.params.id));
    if (idx === -1) return res.status(404).json({ success: false });
    const [removed] = store.expenses.splice(idx, 1);
    addActivityLog({
        actionType: 'DELETE_EXPENSE',
        details: `Deleted expense "${removed.title}" (৳ ${removed.amount})`,
        actorId: req.body.actorId || '202401',
        actorName: req.body.actorName || 'Admin',
        snapshot: { type: 'expense_delete', data: removed }
    });
    saveData();
    res.json({ success: true });
});

// ---------- COMMITTEES ----------
app.get('/api/committees', (_req, res) => {
    res.json(store.committees);
});

app.post('/api/committees', (req, res) => {
    const newCommittee = {
        id: `COM-${Date.now()}`,
        name: String(req.body.name || '').trim(),
        session: String(req.body.session || '').trim(),
        desc: String(req.body.desc || '').trim(),
        members: []
    };
    store.committees.unshift(newCommittee);
    addActivityLog({
        actionType: 'CREATE_COMMITTEE',
        details: `Created committee "${newCommittee.name}"`,
        actorId: req.body.actorId || '202401',
        actorName: req.body.actorName || 'Admin'
    });
    saveData();
    res.json({ success: true, committee: newCommittee });
});

app.delete('/api/committees/:id', (req, res) => {
    const idx = store.committees.findIndex(c => String(c.id) === String(req.params.id));
    if (idx === -1) return res.status(404).json({ success: false });
    const [removed] = store.committees.splice(idx, 1);
    addActivityLog({
        actionType: 'DELETE_COMMITTEE',
        details: `Deleted committee "${removed.name}"`,
        actorId: req.body.actorId || '202401',
        actorName: req.body.actorName || 'Admin',
        snapshot: { type: 'committee_delete', data: removed }
    });
    saveData();
    res.json({ success: true });
});

app.post('/api/committees/:id/members', (req, res) => {
    const committee = store.committees.find(c => String(c.id) === String(req.params.id));
    if (!committee) return res.status(404).json({ success: false });

    const newMember = {
        id: `CM-${Date.now()}`,
        name: String(req.body.name || '').trim(),
        phone: String(req.body.phone || '').trim(),
        email: String(req.body.email || '').trim(),
        designation: String(req.body.designation || '').trim()
    };
    committee.members.push(newMember);
    addActivityLog({
        actionType: 'ADD_COMMITTEE_MEMBER',
        details: `Added ${newMember.name} (${newMember.designation}) to ${committee.name}`,
        actorId: req.body.actorId || '202401',
        actorName: req.body.actorName || 'Admin'
    });
    saveData();
    res.json({ success: true, member: newMember });
});

app.delete('/api/committees/:committeeId/members/:memberId', (req, res) => {
    const committee = store.committees.find(c => String(c.id) === String(req.params.committeeId));
    if (!committee) return res.status(404).json({ success: false });
    const idx = committee.members.findIndex(m => String(m.id) === String(req.params.memberId));
    if (idx === -1) return res.status(404).json({ success: false });
    const [removed] = committee.members.splice(idx, 1);
    addActivityLog({
        actionType: 'REMOVE_COMMITTEE_MEMBER',
        details: `Removed ${removed.name} from ${committee.name}`,
        actorId: req.body.actorId || '202401',
        actorName: req.body.actorName || 'Admin'
    });
    saveData();
    res.json({ success: true });
});

// ---------- NOTICES ----------
app.get('/api/notices', (_req, res) => {
    res.json(store.notices);
});

app.post('/api/notices', (req, res) => {
    const newNotice = {
        id: Date.now(),
        title: String(req.body.title || '').trim(),
        date: String(req.body.date || '').trim(),
        desc: String(req.body.desc || '').trim()
    };
    store.notices.unshift(newNotice);
    addActivityLog({
        actionType: 'CREATE_NOTICE',
        details: `Published notice "${newNotice.title}"`,
        actorId: req.body.actorId || '202401',
        actorName: req.body.actorName || 'Admin'
    });
    saveData();
    res.json({ success: true, notice: newNotice });
});

app.delete('/api/notices/:id', (req, res) => {
    const idx = store.notices.findIndex(n => String(n.id) === String(req.params.id));
    if (idx === -1) return res.status(404).json({ success: false });
    const [removed] = store.notices.splice(idx, 1);
    addActivityLog({
        actionType: 'DELETE_NOTICE',
        details: `Deleted notice "${removed.title}"`,
        actorId: req.body.actorId || '202401',
        actorName: req.body.actorName || 'Admin',
        snapshot: { type: 'notice_delete', data: removed }
    });
    saveData();
    res.json({ success: true });
});

// ---------- GALLERY (MULTI-IMAGE UPLOAD) ----------
app.get('/api/gallery', (_req, res) => {
    res.json(Array.isArray(store.gallery) ? store.gallery : []);
});

app.post('/api/gallery/upload', upload.array('images', 10), (req, res) => {
    try {
        if (!req.files || req.files.length === 0) {
            return res.status(400).json({ success: false, message: 'Please select at least one image.' });
        }

        const caption = String(req.body.caption || '').trim();
        const uploadedItems = req.files.map((file, i) => ({
            id: `GAL-${Date.now()}-${i}-${Math.floor(Math.random() * 1000)}`,
            caption: caption || file.originalname,
            url: `/uploads/${file.filename}`,
            uploadedBy: req.body.actorName || 'Admin',
            uploadedAt: new Date().toLocaleString('en-GB')
        }));

        if (!Array.isArray(store.gallery)) store.gallery = [];
        store.gallery.unshift(...uploadedItems);

        addActivityLog({
            actionType: 'UPLOAD_GALLERY',
            details: `Uploaded ${uploadedItems.length} photo(s) to gallery`,
            actorId: req.body.actorId || '202401',
            actorName: req.body.actorName || 'Admin'
        });
        saveData();

        res.json({
            success: true,
            count: uploadedItems.length,
            items: uploadedItems
        });
    } catch (err) {
        console.error('Gallery upload error:', err);
        res.status(500).json({ success: false, message: 'Failed to upload gallery images.' });
    }
});

app.delete('/api/gallery/:id', (req, res) => {
    if (!Array.isArray(store.gallery)) store.gallery = [];
    const idx = store.gallery.findIndex(g => String(g.id) === String(req.params.id));
    if (idx === -1) return res.status(404).json({ success: false, message: 'Photo not found' });

    const [removed] = store.gallery.splice(idx, 1);
    if (removed && removed.url) {
        const filePath = path.join(__dirname, removed.url.replace(/^\//, ''));
        if (fs.existsSync(filePath)) {
            try { fs.unlinkSync(filePath); } catch (_e) {}
        }
    }

    addActivityLog({
        actionType: 'DELETE_GALLERY',
        details: `Deleted gallery photo "${removed.caption || removed.id}"`,
        actorId: req.body.actorId || '202401',
        actorName: req.body.actorName || 'Admin'
    });
    saveData();
    res.json({ success: true });
});

// ---------- ACTIVITY LOGS, RESTORE & DELETE ----------
app.get('/api/admin/logs', (_req, res) => {
    res.json({
        loginLogs: store.loginLogs,
        activityLogs: store.activityLogs
    });
});

app.post('/api/admin/logs/:id/restore', (req, res) => {
    const log = store.activityLogs.find(l => String(l.id) === String(req.params.id));
    if (!log || !log.snapshot || !log.snapshot.data) {
        return res.status(404).json({ success: false, message: 'No snapshot available to restore.' });
    }

    const { type, data } = log.snapshot;

    if (type === 'payment_edit') {
        const idx = store.payments.findIndex(p => String(p.id) === String(data.id));
        if (idx !== -1) {
            store.payments[idx] = { ...data };
        } else {
            store.payments.unshift({ ...data });
        }
    } else if (type === 'payment_delete') {
        const exists = store.payments.some(p => String(p.id) === String(data.id));
        if (!exists) store.payments.unshift({ ...data });
    } else if (type === 'member_edit') {
        const idx = store.members.findIndex(m => String(m.id) === String(data.id));
        if (idx !== -1) store.members[idx] = { ...data };
    } else if (type === 'member_delete') {
        const exists = store.members.some(m => String(m.id) === String(data.id));
        if (!exists) store.members.push({ ...data });
    } else if (type === 'expense_delete') {
        store.expenses.unshift({ ...data });
    } else if (type === 'committee_delete') {
        store.committees.unshift({ ...data });
    } else if (type === 'notice_delete') {
        store.notices.unshift({ ...data });
    } else if (type === 'monthly_due' && Array.isArray(data)) {
        data.forEach(item => {
            const mem = store.members.find(m => String(m.id) === String(item.id));
            if (mem) mem.due = parseFloat(item.prevDue) || 0;
        });
    }

    log.restored = true;
    saveData();
    res.json({ success: true, message: 'Record restored successfully!' });
});

app.delete('/api/admin/logs/:id', (req, res) => {
    const idx = store.activityLogs.findIndex(l => String(l.id) === String(req.params.id));
    if (idx === -1) {
        return res.status(404).json({ success: false, message: 'Activity log not found!' });
    }
    store.activityLogs.splice(idx, 1);
    saveData();
    res.json({ success: true, message: 'Activity log deleted.' });
});

app.delete('/api/admin/logs', (_req, res) => {
    store.activityLogs.length = 0;
    saveData();
    res.json({ success: true, message: 'All activity logs cleared.' });
});

// ওয়েবসাইট এন্ট্রি Sign Up (data.json -> siteUsers)
app.post('/api/site-auth/signup', (req, res) => {
    try {
        const { name, email, password } = req.body || {};
        const cleanName = String(name || '').trim();
        const cleanEmail = String(email || '').trim().toLowerCase();
        const cleanPass = String(password || '');

        if (!cleanName || !cleanEmail || cleanPass.length < 4) {
            return res.status(400).json({
                success: false,
                message: 'Name, valid email, and password (min 4 chars) are required.'
            });
        }

        if (!Array.isArray(store.siteUsers)) {
            store.siteUsers = [];
        }

        const exists = store.siteUsers.some(u => String(u.email).toLowerCase() === cleanEmail);
        if (exists) {
            return res.status(409).json({
                success: false,
                message: 'An account with this email already exists. Please Sign In.'
            });
        }

        const newUser = {
            id: 'USR-' + Date.now(),
            name: cleanName,
            email: cleanEmail,
            password: cleanPass,
            createdAt: new Date().toISOString()
        };

        store.siteUsers.push(newUser);
        saveData();

        return res.json({
            success: true,
            user: { id: newUser.id, name: newUser.name, email: newUser.email }
        });
    } catch (err) {
        console.error('Site signup error:', err);
        return res.status(500).json({ success: false, message: 'Server error during sign up.' });
    }
});

// ওয়েবসাইট এন্ট্রি Sign In (data.json -> siteUsers)
app.post('/api/site-auth/login', (req, res) => {
    try {
        const { email, password } = req.body || {};
        const cleanEmail = String(email || '').trim().toLowerCase();
        const cleanPass = String(password || '');

        if (!cleanEmail || !cleanPass) {
            return res.status(400).json({
                success: false,
                message: 'Email and password are required.'
            });
        }

        const users = Array.isArray(store.siteUsers) ? store.siteUsers : [];

        const found = users.find(
            u => String(u.email).toLowerCase() === cleanEmail && String(u.password) === cleanPass
        );

        if (found) {
            return res.json({
                success: true,
                user: { id: found.id, name: found.name, email: found.email }
            });
        }

        return res.status(401).json({
            success: false,
            message: 'Invalid email or password.'
        });
    } catch (err) {
        console.error('Site login error:', err);
        return res.status(500).json({ success: false, message: 'Server error during sign in.' });
    }
});

// ওয়েবসাইট এন্ট্রি ইউজার লিস্ট (data.json -> siteUsers)
app.get('/api/site-auth/users', (req, res) => {
    try {
        const users = Array.isArray(store.siteUsers) ? store.siteUsers : [];
        return res.json({
            success: true,
            users
        });
    } catch (err) {
        console.error('Site users list error:', err);
        return res.status(500).json({ success: false, message: 'Failed to load site users.' });
    }
});

app.listen(PORT, () => {
    console.log(`Sigma Future Foundation server running on http://localhost:${PORT}`);
});
