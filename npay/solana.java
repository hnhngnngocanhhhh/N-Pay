import java.util.*;
import java.time.*;
import java.text.NumberFormat;
import java.lang.reflect.Member;
import java.security.SecureRandom;

public class npay {

    static Scanner sc = new Scanner(System.in);
    static final long LIMIT = 300_000;
    static final String BASE58_CHARS = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
    static final SecureRandom random = new SecureRandom();

    static ArrayList<Member> members = new ArrayList<>();
    static ArrayList<Loan> loans = new ArrayList<>();
    static ArrayList<Activity> activities = new ArrayList<>();
    static ArrayList<Transaction> history = new ArrayList<>();

    static Member currentUser = null;
    static int loanId = 1;
    static int activityId = 1;

    static NumberFormat nf =
        NumberFormat.getInstance(new Locale("vi", "VN"));

    static String money(long amount) {
        return nf.format(amount) + " VNĐ";
    }

    // ================= MEMBER =================

    static class Member {
        String username;
        String password;
        String name;
        long balance = 0;
        long reserved = 0;
        LocalDateTime bannedUntil = null;
        String solanaWallet = null;

        Member(String name) {
            this.username = username;
            this.password = password;
            this.name = name;
        }

        long available() {
            return balance - reserved;
        }

        boolean isBanned() {
            return bannedUntil != null && LocalDateTime.now().isBefore(bannedUntil);
        }

        boolean hasSolanaWallet() {
            return solanaWallet != null && !solanaWallet.isEmpty();
        }

        String shortWallet() {
            if (!hasSolanaWallet()) return "Chua lien ket";
            if (solanaWallet.length() <= 10) return solanaWallet;
            return solanaWallet.substring(0, 4) + "..." + solanaWallet.substring(solanaWallet.length() - 4);
        }
    }

    // ================= LOAN =================

    static class Loan {
        int id;
        Member lender;
        Member borrower;
        long amount;
        long remaining;
        boolean approved = false;

        Loan(int id, Member lender, Member borrower,long amount) {
            this.id = id;
            this.lender = lender;
            this.borrower = borrower;
            this.amount = amount;
            this.remaining = amount;
        }
    }

    // ================= ACTIVITY =================

    static class Activity {
        int id;
        String name;
        long totalCost;

        LinkedHashMap<Member, Long> shares =
            new LinkedHashMap<>();

        String status = "WAITING";

        Activity(int id, String name, long totalCost) {
            this.id = id;
            this.name = name;
            this.totalCost = totalCost;
        }
    }

    // ================= TRANSACTION =================

    static class Transaction {
        String member;
        String type;
        String description;
        long amount;
        LocalDateTime time;

        Transaction(String member, String type, String description, long amount) {
            this.member = member;
            this.type = type;
            this.description = description;
            this.amount = amount;
            this.time = LocalDateTime.now();
        }
    }

    // ================= INPUT =================

    static int readInt() {
        try {
            return Integer.parseInt(sc.nextLine().trim());
        } catch (Exception e) {
            return -1;
        }
    }

    static long readLong() {
        try {
            return Long.parseLong(sc.nextLine().trim());
        } catch (Exception e) {
            return -1;
        }
    }

    static Member chooseMember() {
        showMembers();

        System.out.print("Chon thanh vien (1-"+ members.size() + "): ");

        int choice = readInt();

        if (choice < 1 || choice > members.size()) {
            System.out.println("Thanh vien khong hop le!");
            return null;
        }

        return members.get(choice - 1);
    }

    static void showMembers() {
        long totalBalance = 0;
        long totalReserved = 0;
        long totalAvailable = 0;

        for (Member m : members) {
            totalBalance += m.balance;
            totalReserved += m.reserved;
            totalAvailable += m.available();
        }

        System.out.println("\n===== QUY CHUNG CA NHOM =====");
        System.out.println(
            "Tong quy: " + money(totalBalance)
            + " | Dang khoa: " + money(totalReserved)
            + " | Kha dung: " + money(totalAvailable)
        );

        System.out.println("\n===== DANH SACH THANH VIEN =====");

        for (int i = 0; i < members.size(); i++) {
            Member m = members.get(i);

            System.out.println(
                (i + 1) + ". " + m.name
                + " | So du: " + money(m.balance)
                + " | Dang khoa: " + money(m.reserved)
                + " | Kha dung: " + money(m.available())
                + " | Vi Solana: " + m.shortWallet()
                + (m.isBanned() ? " | TAM KHOA 7 NGAY" : "")
            );
        }
    }

    // ================= SOLANA WALLET =================

    static boolean isValidSolanaAddress(String address) {
        if (address == null) return false;
        return address.matches("^[1-9A-HJ-NP-Za-km-z]{32,44}$");
    }

    static void linkSolanaWallet() {
        System.out.println("\n===== LIEN KET VI SOLANA =====");

        Member m = chooseMember();
        if (m == null) return;

        System.out.println("Vi hien tai cua " + m.name + ": "
            + (m.hasSolanaWallet() ? m.solanaWallet : "Chua lien ket"));

        System.out.print("Nhap dia chi vi Solana (Base58, 32-44 ky tu) hoac de trong de huy lien ket: ");
        String address = sc.nextLine().trim();

        if (address.isEmpty()) {
            if (!m.hasSolanaWallet()) {
                System.out.println("Thanh vien chua lien ket vi nao.");
                return;
            }
            String oldWallet = m.solanaWallet;
            m.solanaWallet = null;
            history.add(new Transaction(m.name, "HUY VI SOLANA", "Huy lien ket vi " + oldWallet, 0));
            System.out.println("Da huy lien ket vi Solana cho " + m.name + "!");
            return;
        }

        if (!isValidSolanaAddress(address)) {
            System.out.println("Dia chi vi Solana khong hop le! (Can chuoi Base58 dai 32-44 ky tu)");
            return;
        }

        for (Member other : members) {
            if (other != m && address.equals(other.solanaWallet)) {
                System.out.println("Vi Solana nay da duoc lien ket voi thanh vien " + other.name + "!");
                return;
            }
        }

        m.solanaWallet = address;
        history.add(new Transaction(m.name, "LIEN KET VI", "Lien ket vi Solana: " + m.shortWallet(), 0));
        System.out.println("Lien ket vi Solana thanh cong cho " + m.name + ": " + m.shortWallet());
    }

    // ================= 1. PERSONAL FUND LOCK =================

    static void depositFund() {
        System.out.println("\n===== NAP QUY CA NHAN =====");

        Member m = chooseMember();

        if (m == null) return;

        System.out.println("So du hien tai: " + money(m.balance));

        System.out.print("Nhap so tien muon nap: ");
        long amount = readLong();

        if (amount <= 0) {
            System.out.println("So tien khong hop le!");
            return;
        }

        // Tu dong tra no truoc
        long remaining = amount;

        for (Loan loan : loans) {
            if (loan.borrower == m &&
                loan.approved &&
                loan.remaining > 0 &&
                remaining > 0) {

                long repayment = Math.min(
                    remaining, loan.remaining
                );

                if (loan.lender.balance + repayment > LIMIT) {
                    continue;
                }

                loan.lender.balance += repayment;
                loan.remaining -= repayment;
                remaining -= repayment;

                history.add(new Transaction(
                    m.name,
                    "TRA NO",
                    "Hoan tra cho " + loan.lender.name,
                    -repayment
                ));

                history.add(new Transaction(
                    loan.lender.name,
                    "NHAN HOAN TRA",
                    "Nhan tien tu " + m.name,
                    repayment
                ));

                System.out.println(
                    "Da tu dong tra no: " + money(repayment)
                    + " cho " + loan.lender.name
                );
            }
        }

        if (m.balance + remaining > LIMIT) {
            System.out.println(
                "Vuot han muc 300.000 VNĐ!"
            );
            System.out.println(
                "Tien da dung de tra no se khong bi hoan lai."
            );
            return;
        }

        m.balance += remaining;

        if (remaining > 0) {
            history.add(new Transaction(
                m.name,
                "NAP QUY",
                "Nap tien vao quy ca nhan",
                remaining
            ));
        }

        System.out.println("Nap quy thanh cong!");
        System.out.println("So du: " + money(m.balance));
    }

    // ================= 2. SHARED EXPENSE =================

    static void createActivity() {
        System.out.println("\n===== TAO HOAT DONG NHOM =====");

        System.out.print("Nhap ten hoat dong: ");
        String name = sc.nextLine().trim();

        if (name.isEmpty()) {
            System.out.println("Ten hoat dong khong hop le!");
            return;
        }

        System.out.print("Nhap tong chi phi: ");
        long total = readLong();

        if (total <= 0) {
            System.out.println("Chi phi khong hop le!");
            return;
        }

        System.out.println("\nChon thanh vien tham gia:");
        showMembers();

        System.out.print(
            "Nhap so thu tu, cach nhau bang dau phay (VD: 1,2,3): "
        );

        String input = sc.nextLine();

        LinkedHashSet<Member> participants =
            new LinkedHashSet<>();

        try {
            for (String s : input.split(",")) {
                int index = Integer.parseInt(s.trim());

                if (index < 1 || index > members.size()) {
                    throw new IllegalArgumentException();
                }

                Member m = members.get(index - 1);

                if (m.isBanned()) {
                    System.out.println( m.name + " dang bi han che tham gia!");
                    return;
                }

                participants.add(m);
            }
        } catch (Exception e) {
            System.out.println("Danh sach thanh vien khong hop le!");
            return;
        }

        if (participants.size() < 2) {
            System.out.println(
                "Hoat dong chung can it nhat 2 thanh vien!"
            );
            return;
        }

        long baseShare = total / participants.size();
        long remainder = total % participants.size();

        Activity activity = new Activity(activityId, name, total);

        int position = 0;

        for (Member m : participants) {
            long share = baseShare;

            if (position < remainder) {
                share++;
            }

            if (m.available() < share) {
                System.out.println("Thanh vien " + m.name+ " khong du so du kha dung!");
                System.out.println("Can: " + money(share)+ " | Hien co: " + money(m.available()));
                System.out.println("Hay xu ly khoan vay truoc khi tao hoat dong.");

                return;
            }

            activity.shares.put(m, share);
            position++;
        }

        // Khoa tien cua tung thanh vien
        for (Map.Entry<Member, Long> entry : activity.shares.entrySet()) {

            entry.getKey().reserved += entry.getValue();
        }

        activities.add(activity);

        System.out.println("\nTao hoat dong thanh cong!");
        System.out.println("Ma hoat dong: " + activityId);

        for (Map.Entry<Member, Long> entry :
                activity.shares.entrySet()) {

            System.out.println(entry.getKey().name + ": "+ money(entry.getValue()) );
        }

        activityId++;
    }

    // ================= 3. EMERGENCY LENDING =================

    static void requestLoan() {
        System.out.println("\n===== YEU CAU VAY NOI BO =====");

        System.out.println("Nguoi muon vay:");
        Member borrower = chooseMember();

        if (borrower == null) return;

        System.out.println("Nguoi cho vay:");
        Member lender = chooseMember();

        if (lender == null) return;

        if (borrower == lender) {
            System.out.println( "Khong the vay tien cua chinh minh!");
            return;
        }

        System.out.print("Nhap so tien muon vay: ");
        long amount = readLong();

        if (amount <= 0 || amount > lender.available() || borrower.balance + amount > LIMIT) {

            System.out.println("Khong du dieu kien tao khoan vay!" );
            return;
        }

        Loan loan = new Loan(
            loanId++, lender, borrower, amount
        );

        loans.add(loan);

        System.out.println("Da tao yeu cau vay. Cho nguoi cho vay xac nhan." );
        System.out.println("Ma khoan vay: " + loan.id);
    }

    static void approveLoan() {
        System.out.println("\n===== DUYET KHOAN VAY =====");

        boolean found = false;

        for (Loan loan : loans) {
            if (!loan.approved && loan.remaining > 0) {
                found = true;

                System.out.println(
                    "Ma: " + loan.id
                    + " | Nguoi vay: " + loan.borrower.name
                    + " | Nguoi cho vay: " + loan.lender.name
                    + " | So tien: " + money(loan.amount)
                );
            }
        }

        if (!found) {
            System.out.println("Khong co yeu cau vay!");
            return;
        }

        System.out.print("Nhap ma khoan vay: ");
        int id = readInt();

        Loan selected = null;

        for (Loan loan : loans) {
            if (loan.id == id && !loan.approved) {
                selected = loan;
                break;
            }
        }

        if (selected == null) {
            System.out.println("Khoan vay khong hop le!");
            return;
        }

        System.out.println( "Xac nhan voi tu cach nguoi cho vay: " + selected.lender.name);
        System.out.print("1. Dong y | 2. Tu choi: ");
        int choice = readInt();

        if (choice != 1 && choice != 2) {
            System.out.println("Lua chon khong hop le!");
            return;
        }

        if (choice == 2) {
            loans.remove(selected);
            System.out.println("Yeu cau vay da bi tu choi.");
            return;
        }

        Member lender = selected.lender;
        Member borrower = selected.borrower;

        if (lender.available() < selected.amount ||
            borrower.balance + selected.amount > LIMIT) {

            System.out.println( "So du da thay doi. Khong the duyet khoan vay!");
            return;
        }

        lender.balance -= selected.amount;
        borrower.balance += selected.amount;
        selected.approved = true;

        history.add(new Transaction(lender.name, "CHO VAY", "Cho " + borrower.name + " vay", -selected.amount));
        history.add(new Transaction(borrower.name, "NHAN VAY","Nhan tien vay tu " + lender.name, selected.amount ));

        System.out.println("Khoan vay da duoc duyet!");
    }

    static void showLoans() {
        System.out.println("\n===== DANH SACH KHOAN VAY =====");

        if (loans.isEmpty()) {
            System.out.println("Chua co khoan vay nao!");
            return;
        }

        for (Loan loan : loans) {
            System.out.println("-------------------------");
            System.out.println("Ma vay: " + loan.id);
            System.out.println("Nguoi cho vay: " + loan.lender.name);
            System.out.println("Nguoi vay: " + loan.borrower.name);
            System.out.println("Khoan vay: " + money(loan.amount));
            System.out.println("Con no: " + money(loan.remaining));
            System.out.println("Trang thai: "+ (loan.approved ? "DA DUYET" : "CHO DUYET") );
        }
    }

    // ================= 4. ANTI-EVASION =================

    static void leaveActivity() {
        System.out.println("\n===== KIEM SOAT RUT KHOI HOAT DONG =====");

        System.out.print("Nhap ma hoat dong: ");
        int id = readInt();

        Activity selected = null;

        for (Activity a : activities) {
            if (a.id == id && a.status.equals("WAITING")) {
                selected = a;
                break;
            }
        }

        if (selected == null) {
            System.out.println("Hoat dong khong hop le!");
            return;
        }

        System.out.println("Chon thanh vien:");
        Member m = chooseMember();

        if (m == null) return;

        if (!selected.shares.containsKey(m)) {
            System.out.println("Thanh vien khong tham gia hoat dong nay!");
            return;
        }

        m.bannedUntil = LocalDateTime.now().plusDays(7);

        System.out.println("Ghi nhan vi pham cam ket tham gia!" );

        System.out.println("Thanh vien " + m.name + " bi han che tham gia hoat dong moi trong 7 ngay." );

        System.out.println("Phan tien da khoa van duoc giu cho den khi "+ "hoat dong duoc thanh toan hoac huy hop le." );
    }

    // ================= SETTLEMENT =================

    static void settleActivity() {
        System.out.println("\n===== THANH TOAN HOAT DONG =====");

        showActivities();

        System.out.print("Nhap ma hoat dong: ");
        int id = readInt();

        Activity selected = findActivity(id);

        if (selected == null ||
            !selected.status.equals("WAITING")) {

            System.out.println("Hoat dong khong hop le!");
            return;
        }

        // Kiem tra truoc khi thanh toan
        for (Map.Entry<Member, Long> entry :
                selected.shares.entrySet()) {

            Member m = entry.getKey();
            long share = entry.getValue();

            if (m.reserved < share || m.balance < share) {
                System.out.println("Loi du lieu tai san cua " + m.name);
                return;
            }
        }

        for (Map.Entry<Member, Long> entry :
                selected.shares.entrySet()) {

            Member m = entry.getKey();
            long share = entry.getValue();

            m.balance -= share;
            m.reserved -= share;

            history.add(new Transaction(m.name,"CHI PHI CHUNG",selected.name,-share));
        }

        selected.status = "PAID";

        System.out.println("Thanh toan hoat dong thanh cong!");
    }

    static void cancelActivity() {
        System.out.println("\n===== HUY HOAT DONG =====");

        showActivities();

        System.out.print("Nhap ma hoat dong: ");
        int id = readInt();

        Activity selected = findActivity(id);

        if (selected == null ||
            !selected.status.equals("WAITING")) {

            System.out.println("Khong the huy hoat dong!");
            return;
        }

        for (Map.Entry<Member, Long> entry : selected.shares.entrySet()) {

            entry.getKey().reserved -= entry.getValue();
        }

        selected.status = "CANCELLED";

        System.out.println("Da huy hoat dong va mo khoa so tien duoc giu!");
    }

    // ================= ACTIVITY INFORMATION =================

    static Activity findActivity(int id) {
        for (Activity a : activities) {
            if (a.id == id) return a;
        }
        return null;
    }

    static void showActivities() {
        System.out.println("\n===== DANH SACH HOAT DONG =====");

        if (activities.isEmpty()) {
            System.out.println("Chua co hoat dong!");
            return;
        }

        for (Activity a : activities) {
            System.out.println("-------------------------");
            System.out.println("Ma: " + a.id);
            System.out.println("Ten: " + a.name);
            System.out.println("Tong chi phi: " + money(a.totalCost));
            System.out.println("Trang thai: " + a.status);

            for (Map.Entry<Member, Long> entry :
                    a.shares.entrySet()) {

                System.out.println(
                    entry.getKey().name + ": "
                    + money(entry.getValue())
                );
            }
        }
    }

    // ================= TRANSACTION HISTORY =================

    static void showHistory() {
        System.out.println("\n===== LICH SU GIAO DICH =====");

        if (history.isEmpty()) {
            System.out.println("Chua co giao dich!");
            return;
        }

        for (Transaction t : history) {
            System.out.println("-------------------------");
            System.out.println("Thanh vien: " + t.member);
            System.out.println("Loai: " + t.type);
            System.out.println("Noi dung: " + t.description);
            System.out.println("So tien: " + money(t.amount));
            System.out.println("Thoi gian: " + t.time);
        }
    }

    // ================= MAIN MENU =================

    static void menu() {
        System.out.println("\n==================================");
        System.out.println("       npay ");
        System.out.println("==================================");
        System.out.println("1. Xem tai san thanh vien");
        System.out.println("2. Nap quy ca nhan");
        System.out.println("3. Tao hoat dong chung");
        System.out.println("4. Gui yeu cau vay tien");
        System.out.println("5. Duyet khoan vay");
        System.out.println("6. Xem khoan vay");
        System.out.println("7. Thanh toan hoat dong");
        System.out.println("8. Huy hoat dong");
        System.out.println("9. Roi hoat dong / Kiem soat vi pham");
        System.out.println("10. Xem danh sach hoat dong");
        System.out.println("11. Lich su giao dich");
        System.out.println("12. Lien ket vi Solana");
        System.out.println("0. Thoat");
        System.out.println("==================================");
        System.out.print("Nhap lua chon: ");
    }

    // ================= TAO VI SOLANA =================

    static String generateSolanaAddress() {
        String address;
        boolean exists;
        do {
            StringBuilder sb = new StringBuilder(44);
            for (int i = 0; i < 44; i++) {
                sb.append(BASE58_CHARS.charAt(random.nextInt(BASE58_CHARS.length())));
            }
            address = sb.toString();
            exists = false;
            for (Member m : members) {
                if (address.equals(m.solanaWallet)) {
                    exists = true;
                    break;
                }
            }
        } while (exists);
        return address;
    }

    static void registerAccount() {
        System.out.println("\n===== DANG KY TAI KHOAN =====");
        System.out.print("Nhap ten dang nhap (username): ");
        String username = sc.nextLine().trim().toLowerCase();

        if (username.isEmpty() || username.contains(" ")) {
            System.out.println("Username khong hop le!");
            return;
        }
        for (Member m : members) {
            if (m.username.equalsIgnoreCase(username)) {
                System.out.println("Username da ton tai!");
                return;
            }
        }

        System.out.print("Nhap mat khau: ");
        String password = sc.nextLine().trim();
        if (password.isEmpty()) {
            System.out.println("Mat khau khong duoc de trong!");
            return;
        }

        System.out.print("Nhap ten hien thi: ");
        String name = sc.nextLine().trim();
        if (name.isEmpty()) {
            System.out.println("Ten hien thi khong duoc de trong!");
            return;
        }

        Member newMember = new Member(username, password, name);

        System.out.println("Ban muon tao vi Solana ngay bay gio khong?");
        System.out.println("1. Tu dong tao vi Solana moi");
        System.out.println("2. Nhap dia chi vi Solana co san");
        System.out.println("3. Bo qua");
        System.out.print("Chon: ");
        int wChoice = readInt();

        if (wChoice == 1) {
            newMember.solanaWallet = generateSolanaAddress();
            System.out.println("Da tao vi Solana: " + newMember.solanaWallet);
        } else if (wChoice == 2) {
            System.out.print("Nhap dia chi vi Solana: ");
            String addr = sc.nextLine().trim();
            if (isValidSolanaAddress(addr)) {
                newMember.solanaWallet = addr;
                System.out.println("Da lien ket vi: " + newMember.shortWallet());
            } else {
                System.out.println("Vi khong hop le, bo qua buoc lien ket vi.");
            }
        }

        members.add(newMember);
        System.out.println("Dang ky thanh cong! Hay chon Dang nhap de tiep tuc.");
    }

    static boolean loginAccount() {
        System.out.println("\n===== DANG NHAP =====");
        System.out.print("Username: ");
        String username = sc.nextLine().trim().toLowerCase();
        System.out.print("Mat khau: ");
        String password = sc.nextLine().trim();

        for (Member m : members) {
            if (m.username.equalsIgnoreCase(username) && m.password.equals(password)) {
                currentUser = m;
                System.out.println("Dang nhap thanh cong! Xin chao " + m.name);
                return true;
            }
        }
        System.out.println("Sai username hoac mat khau!");
        return false;
    }

    static boolean startAuthScreen() {
        while (currentUser == null) {
            System.out.println("\n==================================");
            System.out.println("         npay - XAC THUC          ");
            System.out.println("==================================");
            System.out.println("1. Dang nhap");
            System.out.println("2. Dang ky tai khoan & Tao vi Solana");
            System.out.println("0. Thoat");
            System.out.print("Chon: ");
            int c = readInt();

            if (c == 1) {
                if (loginAccount()) return true;
            } else if (c == 2) {
                registerAccount();
            } else if (c == 0) {
                return false;
            } else {
                System.out.println("Lua chon khong hop le!");
            }
        }
        return true;
    }
    public static void main(String[] args) {

        members.add(new Member("Ngoc Anh"));
        members.add(new Member("Tuyết Nhi"));
        members.add(new Member("Kim Nguyên"));
        members.add(new Member("Đỗ Nhi"));

        if (!startAuthScreen()) {
            sc.close();
            return;
        }

        int choice;

        do {
            menu();
            choice = readInt();

            switch (choice) {
                case 1:
                    showMembers();
                    break;

                case 2:
                    depositFund();
                    break;

                case 3:
                    createActivity();
                    break;

                case 4:
                    requestLoan();
                    break;

                case 5:
                    approveLoan();
                    break;

                case 6:
                    showLoans();
                    break;

                case 7:
                    settleActivity();
                    break;

                case 8:
                    cancelActivity();
                    break;

                case 9:
                    leaveActivity();
                    break;

                case 10:
                    showActivities();
                    break;

                case 11:
                    showHistory();
                    break;

                case 12:
                    linkSolanaWallet();
                    break;

                case 0:
                    System.out.println("Cam on ban da su dung npay!" );
                    break;

                default:
                    System.out.println("Lua chon khong hop le!");
            }

        } while (choice != 0);

        sc.close();
    }
}