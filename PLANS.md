# Project Architecture Plans for Road Surveying

This document outlines the various architectural plans discussed for the road crack surveying project. Each plan includes a description of the setup, its advantages (Pros), and its disadvantages (Cons).

---

## Plan A: Initial Field Test Setup (Multi-Device Wi-Fi)

This was the first setup proposed for field testing, using a laptop as the main workstation.

### Setup
*   **Phone A:** Acts as a Wi-Fi hotspot.
*   **Phone B:** Runs the DroidCam app to serve as a wireless webcam.
*   **Laptop:** Connects to Phone A's hotspot. A web browser on the laptop runs the React application. The laptop captures the video stream from Phone B and records GPS data using its own internal location services.

### Pros
*   **Uses Existing Hardware:** No need to acquire new devices.
*   **Laptop Interface:** Provides a large screen and full keyboard for controlling the application.

### Cons
*   **Critically Poor GPS Accuracy:** This is the biggest flaw. The application records GPS data from the laptop, which typically relies on inaccurate Wi-Fi positioning. This is not suitable for tracking a moving vehicle and will not produce a usable dataset for mapping road cracks.
*   **Unreliable Video Stream:** The DroidCam video feed is streamed over Wi-Fi, which can be laggy, low-quality, or disconnect due to network instability or interference.

---

## Plan B: Field Test with USB Tethering

This plan is a minor iteration on Plan A, aiming to improve the video stream's reliability.

### Setup
*   **Phone A:** Provides internet/network if needed.
*   **Phone B:** Connected directly to the laptop via a **USB cable** and runs the DroidCam app.
*   **Laptop:** Runs the React application. It receives the video stream from Phone B over USB and records GPS data using its own internal location services.

### Pros
*   **Stable Video Feed:** Using USB for the camera connection is much more reliable, stable, and provides a higher quality video stream than Wi-Fi.
*   **Laptop Interface:** Retains the benefit of a large screen and keyboard.

### Cons
*   **Does NOT Fix GPS:** The critical flaw of using the laptop's inaccurate GPS remains. This plan will still produce a poor-quality GPS track.

---

## Plan C: The "Developer" Setup (Laptop + Phone GPS via DevTools)

This plan uses a built-in browser feature to "trick" the laptop into using the phone's high-quality GPS for testing purposes.

### Setup
*   **Phone:** Connected to the laptop via USB with "USB Debugging" enabled in developer settings.
*   **Laptop:** Runs the React application in Google Chrome. The developer (you) opens the Chrome DevTools (**F12**), navigates to the **Sensors** tab, and overrides the laptop's geolocation with the connected phone's sensors.

### Pros
*   **Accurate GPS for Testing:** This is the only multi-device setup that feeds high-quality GPS data into the application without requiring code changes.
*   **Excellent for Development:** It allows you to test the entire application with real-world, accurate data while still working comfortably on your laptop.

### Cons
*   **Not for Production Surveys:** This is a developer feature, not a robust solution for field work. It can be fragile, the connection might drop, and it requires having the developer tools open. It is not a simple "press start" solution for a non-technical user.

---

## Plan D: Recommended Web-Based Solution (App on Phone)

This plan simplifies the architecture by running the entire operation on the most capable device: the phone.

### Setup
*   The React application is deployed to a web hosting service (e.g., Netlify, Vercel).
*   A **single phone** navigates to the application's URL in its web browser.
*   The application uses the phone's camera and the phone's hardware GPS directly. All recording, processing, and saving happens on the phone.

### Pros
*   **Solves GPS Accuracy:** The application uses the phone's high-quality hardware GPS, providing the accuracy needed for the project.
*   **Simple and Elegant:** Dramatically simplifies the hardware setup. No need for multiple devices, tethering, or DroidCam.
*   **Reliable Data Sources:** The camera and GPS are on the same device, eliminating potential synchronization issues between separate hardware.

### Cons
*   **Browser Limitations:** This is the main tradeoff. A mobile browser is not designed for long-duration, resource-heavy tasks. The recording could still fail on a long drive due to:
    *   **Storage Quotas:** IndexedDB has storage limits that a long video will likely exceed.
    *   **OS Restrictions:** The phone's operating system may shut down the browser tab to save power if the screen locks or you switch apps.
    *   **Overheating/Throttling:** Constant video encoding can cause the phone to overheat and slow down, potentially corrupting the data.

---

## Plan E: Professional-Grade Solution (Native App)

This plan represents the most robust and reliable solution if the limitations of the web-based approach (Plan D) prove to be a blocker for long surveys.

### Setup
*   A **native mobile application** (built for iOS or Android) is developed.
*   This native app performs the same logic as the web app: it records video from the camera and location data from the GPS.

### Pros
*   **Maximum Reliability:** A native app is not subject to the same browser limitations.
    *   It has full access to the device's storage, solving the storage quota problem.
    *   It can run as a proper background service, preventing the OS from easily shutting it down.
    *   It has more direct control over hardware and can better manage memory and processing, reducing the risk of crashes.
*   **Best Performance:** Offers the most efficient use of the phone's resources.

### Cons
*   **Different Technology Stack:** Requires building a completely new application using native development skills (e.g., Swift for iOS, Kotlin for Android) or a cross-platform framework (like React Native or Flutter). It is a significantly larger development effort.
